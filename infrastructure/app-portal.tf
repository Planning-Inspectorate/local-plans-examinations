locals {
  portal_auth_excluded_paths = concat(
    var.environment == "test" ? ["/"] : [],
    contains(["dev", "test", "training"], var.environment) ? ["/style.css"] : []
  )
}

module "app_portal" {
  #checkov:skip=CKV_TF_1: Use of commit hash are not required for our Terraform modules
  source = "github.com/Planning-Inspectorate/infrastructure-modules.git//modules/node-app-service?ref=1.57"

  resource_group_name = azurerm_resource_group.primary.name
  location            = module.primary_region.location

  # naming
  app_name        = "portal"
  resource_suffix = var.environment
  service_name    = local.service_name
  tags            = local.tags

  # service plan & scaling
  app_service_plan_id                  = azurerm_service_plan.apps.id
  app_service_plan_resource_group_name = azurerm_resource_group.primary.name
  worker_count                         = var.apps_config.app_service_plan.worker_count

  # container
  container_registry_name = var.tooling_config.container_registry_name
  container_registry_rg   = var.tooling_config.container_registry_rg
  image_name              = "local-plans/portal"

  # networking
  app_service_private_dns_zone_id = data.azurerm_private_dns_zone.app_service.id
  inbound_vnet_connectivity       = var.apps_config.private_endpoint_enabled
  integration_subnet_id           = azurerm_subnet.apps.id
  endpoint_subnet_id              = azurerm_subnet.main.id
  outbound_vnet_connectivity      = true

  # public access via Front Door
  front_door_restriction = true
  public_network_access  = true

  # monitoring
  action_group_ids                  = local.action_group_ids
  log_analytics_workspace_id        = azurerm_log_analytics_workspace.main.id
  monitoring_alerts_enabled         = var.alerts_enabled
  health_check_path                 = "/health"
  health_check_eviction_time_in_min = var.health_check_eviction_time_in_min

  #Easy Auth setting
  auth_config = {
    auth_enabled           = var.auth_config_portal.auth_enabled
    require_authentication = var.auth_config_portal.auth_enabled
    auth_client_id         = var.auth_config_portal.auth_client_id
    #checkov:skip=CKV_SECRET_6: "Secret is securely stored in Key Vault"
    auth_provider_secret = "MICROSOFT_PROVIDER_AUTHENTICATION_SECRET"
    auth_tenant_endpoint = "https://login.microsoftonline.com/${data.azurerm_client_config.current.tenant_id}/v2.0"
    allowed_applications = var.auth_config_portal.application_id
    allowed_audiences    = "https://${var.web_domains.portal}/.auth/login/aad/callback"
    excluded_paths       = local.portal_auth_excluded_paths
  }

  app_settings = {
    APPLICATIONINSIGHTS_CONNECTION_STRING      = local.key_vault_refs["app-insights-connection-string"]
    ApplicationInsightsAgent_EXTENSION_VERSION = "~3"
    NODE_ENV                                   = var.apps_config.node_environment
    APP_HOSTNAME                               = var.web_domains.portal
    ENVIRONMENT                                = var.environment
    OTP_BYPASS_CODE                            = var.environment == "prod" ? "" : "12345"

    AUTH_RATE_LIMIT_MAX = var.environment == "test" ? "100" : ""

    # logging
    LOG_LEVEL = var.apps_config.logging.level

    # database connection
    SQL_CONNECTION_STRING = local.key_vault_refs["sql-app-connection-string"]

    # document storage
    BLOB_STORE_ACCOUNT_URL = azurerm_storage_account.documents.primary_blob_endpoint
    BLOB_STORE_CONTAINER   = azurerm_storage_container.local_planning_documents.name

    #Gov Notify
    GOV_NOTIFY_API_KEY                         = local.key_vault_refs["localplans-gov-notify-api-key"]
    GOV_NOTIFY_AUTH_CODE_TEMPLATE_ID           = var.gov_notify.templates.auth_id
    GOV_NOTIFY_GW2_SUBMISSION_TEMPLATE_ID      = var.gov_notify.templates.gw2_submission_id
    GOV_NOTIFY_GW3_SUBMISSION_TEMPLATE_ID      = var.gov_notify.templates.gw3_submission_id
    GOV_NOTIFY_GW3_SUBMISSION_CO_TEMPLATE_ID   = var.gov_notify.templates.gw3_submission_co_id
    GOV_NOTIFY_GW3_RESUBMISSION_TEMPLATE_ID    = var.gov_notify.templates.gw3_resubmission_id
    GOV_NOTIFY_GW3_RESUBMISSION_CO_TEMPLATE_ID = var.gov_notify.templates.gw3_resubmission_co_id
    LOCAL_PLANS_TEAM_EMAIL                     = "enquiries@planninginspectorate.gov.uk"

    # Entra app registration, to look up case officer emails in Microsoft Graph
    # (needs the Graph application permission User.Read.All, with admin consent)
    ENTRA_CLIENT_ID     = var.apps_config.auth.client_id
    ENTRA_CLIENT_SECRET = local.key_vault_refs["localplans-client-secret"]
    ENTRA_TENANT_ID     = data.azurerm_client_config.current.tenant_id

    # Microsoft Clarity tracking id (optional)
    CLARITY_ID = var.clarity_id

    # Google Analytics measurement id (optional)
    GOOGLE_ANALYTICS_ID = var.google_analytics_id

    # retries
    RETRY_MAX_ATTEMPTS = "3"
    # got default retry codes
    # https://github.com/sindresorhus/got/blob/main/documentation/7-retry.md
    RETRY_STATUS_CODES = "408,413,429,500,502,503,504,521,522,524"

    #Auth
    MICROSOFT_PROVIDER_AUTHENTICATION_SECRET = local.key_vault_refs["microsoft-provider-authentication-secret"]
    WEBSITE_AUTH_AAD_ALLOWED_TENANTS         = data.azurerm_client_config.current.tenant_id
    # Disable identity flow to resolve HTTP 431 - 431 Request Header Fields Too Large
    # https://learn.microsoft.com/en-us/azure/app-service/reference-app-settings?tabs=kudu%2Cdotnet#-authentication-and-authorization
    WEBSITE_AUTH_DISABLE_IDENTITY_FLOW = "true"

    # sessions
    MANAGED_REDIS_URL       = local.managed_redis_url
    REDIS_CONNECTION_STRING = local.key_vault_refs["redis-connection-string"]
    SESSION_SECRET          = local.key_vault_refs["session-secret-portal"]

    # ODW
    ODW_SERVICE_BUS_NAME = var.odw_config == null ? null : var.odw_config.service_bus_name
  }

  providers = {
    azurerm         = azurerm
    azurerm.tooling = azurerm.tooling
  }
}

## RBAC for secrets
resource "azurerm_role_assignment" "app_web_secrets_user" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = module.app_portal.principal_id
}

## RBAC for secrets (staging slot)
resource "azurerm_role_assignment" "app_web_staging_secrets_user" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = module.app_portal.staging_principal_id
}

## RBAC for document storage
resource "azurerm_role_assignment" "app_web_documents_contributor" {
  scope                = azurerm_storage_account.documents.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = module.app_portal.principal_id
}

## RBAC for document storage (staging slot)
resource "azurerm_role_assignment" "app_web_staging_documents_contributor" {
  scope                = azurerm_storage_account.documents.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = module.app_portal.staging_principal_id
}


# sessions
resource "random_password" "web_session_secret" {
  length  = 32
  special = true
}

resource "azurerm_key_vault_secret" "web_session_secret" {
  #checkov:skip=CKV_AZURE_41: TODO: Secret rotation
  key_vault_id = azurerm_key_vault.main.id
  name         = "${local.service_name}-portal-session-secret"
  value        = random_password.web_session_secret.result
  content_type = "session-secret"

  tags = local.tags
}

# Managed redis access
resource "azurerm_managed_redis_access_policy_assignment" "portal" {
  managed_redis_id = azurerm_managed_redis.cache.id
  object_id        = module.app_portal.principal_id
}
resource "azurerm_managed_redis_access_policy_assignment" "portal_staging" {
  managed_redis_id = azurerm_managed_redis.cache.id
  object_id        = module.app_portal.staging_principal_id
}
