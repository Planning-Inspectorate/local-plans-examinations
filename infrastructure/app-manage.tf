module "app_manage" {
  #checkov:skip=CKV_TF_1: Use of commit hash are not required for our Terraform modules
  source = "github.com/Planning-Inspectorate/infrastructure-modules.git//modules/node-app-service?ref=1.57"

  resource_group_name = azurerm_resource_group.primary.name
  location            = module.primary_region.location

  # naming
  app_name        = "manage"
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
  image_name              = "local-plans/manage"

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

  app_settings = {
    APPLICATIONINSIGHTS_CONNECTION_STRING      = local.key_vault_refs["app-insights-connection-string"]
    ApplicationInsightsAgent_EXTENSION_VERSION = "~3"
    NODE_ENV                                   = var.apps_config.node_environment
    ENVIRONMENT                                = var.environment


    APP_HOSTNAME                  = var.web_domains.manage
    PORTAL_HOSTNAME               = "https://${var.web_domains.portal}"
    PORTAL_URL                    = "https://${var.web_domains.portal}"
    AUTH_CLIENT_ID                = var.apps_config.auth.client_id
    AUTH_CLIENT_SECRET            = local.key_vault_refs["localplans-client-secret"]
    AUTH_GROUP_APPLICATION_ACCESS = var.apps_config.auth.group_application_access
    AUTH_TENANT_ID                = data.azurerm_client_config.current.tenant_id
    AUTH_RATE_LIMIT_MAX           = var.environment == "test" ? "10000" : ""
    ENTRA_GROUP_ID_CASE_OFFICERS  = var.apps_config.entra.group_ids.case_officers
    ENTRA_GROUP_ID_INSPECTORS     = var.apps_config.entra.group_ids.inspectors

    # Analytics tracking ids (optional)
    CLARITY_ID          = var.manage_clarity_id
    GOOGLE_ANALYTICS_ID = var.manage_google_analytics_id

    # logging
    LOG_LEVEL = var.apps_config.logging.level

    # database connection
    SQL_CONNECTION_STRING = local.key_vault_refs["sql-app-connection-string"]

    # GOV Notify
    GOV_NOTIFY_API_KEY                                   = local.key_vault_refs["localplans-gov-notify-api-key"]
    GOV_NOTIFY_WEBHOOK_TOKEN                             = local.key_vault_refs["gov-notify-webhook-token"]
    GOV_NOTIFY_CREATE_CASE_TEMPLATE_ID                   = var.gov_notify.templates.case_created
    GOV_NOTIFY_GW2_ASSESSOR_UPDATED_ASSESSOR_TEMPLATE_ID = var.gov_notify.templates.gw2_assessor_updated_assessor
    GOV_NOTIFY_GW2_ASSESSOR_UPDATED_LPA_TEMPLATE_ID      = var.gov_notify.templates.gw2_assessor_updated_lpa
    GOV_NOTIFY_GW2_WORKSHOP_INSPECTOR_TEMPLATE_ID        = var.gov_notify.templates.gw2_workshop_inspector
    GOV_NOTIFY_GW2_WORKSHOP_LPA_TEMPLATE_ID              = var.gov_notify.templates.gw2_workshop_lpa
    GOV_NOTIFY_GW2_WORKSHOP_AGENDA_TEMPLATE_ID           = var.gov_notify.templates.gw2_workshop_agenda
    GOV_NOTIFY_GW2_REPORT_UPLOADED_TEMPLATE_ID           = var.gov_notify.templates.gw2_report_uploaded
    GOV_NOTIFY_GW3_ASSESSOR_UPDATED_ASSESSOR_TEMPLATE_ID = var.gov_notify.templates.gw3_assessor_updated_assessor
    GOV_NOTIFY_GW3_ASSESSOR_UPDATED_LPA_TEMPLATE_ID      = var.gov_notify.templates.gw3_assessor_updated_lpa
    GOV_NOTIFY_GW3_PASS_TEMPLATE_ID                      = var.gov_notify.templates.gw3_passed
    GOV_NOTIFY_GW3_RESUBMISSION_REQUIRED_TEMPLATE_ID     = var.gov_notify.templates.gw3_resubmission_required
    GOV_NOTIFY_APPOINTED_INSPECTOR_TEMPLATE_ID           = var.gov_notify.templates.appointedInspectorNotifyId
    GOV_NOTIFY_APPOINTED_INSPECTOR_LPA_TEMPLATE_ID       = var.gov_notify.templates.appointedInspectorLpaNotifyId
    GOV_NOTIFY_EXAMINATION_OUTCOME_SOUND_TEMPLATE_ID     = var.gov_notify.templates.examinationOutcomeSoundId
    GOV_NOTIFY_EXAMINATION_OUTCOME_UNSOUND_TEMPLATE_ID   = var.gov_notify.templates.examinationOutcomeUnsoundId
    LOCAL_PLANS_TEAM_EMAIL                               = "enquiries@planninginspectorate.gov.uk"

    # document storage
    BLOB_STORE_ACCOUNT_URL = azurerm_storage_account.documents.primary_blob_endpoint
    BLOB_STORE_CONTAINER   = azurerm_storage_container.local_planning_documents.name

    # retries
    RETRY_MAX_ATTEMPTS = "3"
    # got default retry codes
    # https://github.com/sindresorhus/got/blob/main/documentation/7-retry.md
    RETRY_STATUS_CODES = "408,413,429,500,502,503,504,521,522,524"

    # sessions
    MANAGED_REDIS_URL       = local.managed_redis_url
    REDIS_CONNECTION_STRING = local.key_vault_refs["redis-connection-string"]
    SESSION_SECRET          = local.key_vault_refs["session-secret-manage"]

    # ODW
    ODW_SERVICE_BUS_NAME = var.odw_service_bus_connection_enabled ? var.odw_service_bus_name : null

  }

  providers = {
    azurerm         = azurerm
    azurerm.tooling = azurerm.tooling
  }
}

## RBAC for secrets
resource "azurerm_role_assignment" "app_manage_secrets_user" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = module.app_manage.principal_id
}

## RBAC for secrets (staging slot)
resource "azurerm_role_assignment" "app_manage_web_staging_secrets_user" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = module.app_manage.staging_principal_id
}

## RBAC for document storage
resource "azurerm_role_assignment" "app_manage_documents_contributor" {
  scope                = azurerm_storage_account.documents.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = module.app_manage.principal_id
}

## RBAC for document storage (staging slot)
resource "azurerm_role_assignment" "app_manage_staging_documents_contributor" {
  scope                = azurerm_storage_account.documents.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = module.app_manage.staging_principal_id
}

## RBAC for ODW Service Bus
resource "azurerm_role_assignment" "back_office_odw_service_bus_data_sender" {
  count                = var.odw_service_bus_connection_enabled ? 1 : 0
  scope                = data.azurerm_servicebus_namespace.odw[0].id
  role_definition_name = "Azure Service Bus Data Sender"
  principal_id         = module.app_manage.staging_principal_id
}

# sessions
resource "random_password" "manage_session_secret" {
  length  = 32
  special = true
}

resource "azurerm_key_vault_secret" "manage_session_secret" {
  #checkov:skip=CKV_AZURE_41: TODO: Secret rotation
  key_vault_id = azurerm_key_vault.main.id
  name         = "${local.service_name}-manage-session-secret"
  value        = random_password.manage_session_secret.result
  content_type = "session-secret"

  tags = local.tags
}

# gov-notify-webhook-token
resource "random_password" "gov_notify_webhook_token" {
  length  = 43
  special = true
}

resource "azurerm_key_vault_secret" "gov_notify_webhook_token" {
  #checkov:skip=CKV_AZURE_41: TODO: Secret rotation
  key_vault_id = azurerm_key_vault.main.id
  name         = "${local.service_name}-gov-notify-webhook-token"
  value        = random_password.gov_notify_webhook_token.result
  content_type = "plaintext"

  tags = local.tags
}

# managed redis access
resource "azurerm_managed_redis_access_policy_assignment" "manage" {
  managed_redis_id = azurerm_managed_redis.cache.id
  object_id        = module.app_manage.principal_id
}
resource "azurerm_managed_redis_access_policy_assignment" "manage_staging" {
  managed_redis_id = azurerm_managed_redis.cache.id
  object_id        = module.app_manage.staging_principal_id
}
