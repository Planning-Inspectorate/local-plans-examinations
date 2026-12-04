resource "azurerm_storage_account" "documents" {
  #TODO: Customer Managed Keys
  #checkov:skip=CKV2_AZURE_1: Customer Managed Keys not implemented yet
  #checkov:skip=CKV2_AZURE_18: Customer Managed Keys not implemented yet
  #TODO: Logging
  #checkov:skip=CKV_AZURE_33: Logging not implemented yet
  #checkov:skip=CKV2_AZURE_8: Logging not implemented yet
  #checkov:skip=CKV_AZURE_43: "Ensure Storage Accounts adhere to the naming rules"
  #checkov:skip=CKV2_AZURE_38: "Ensure soft-delete is enabled on Azure storage account"
  #checkov:skip=CKV2_AZURE_40: "Ensure storage account is not configured with Shared Key authorization"
  #checkov:skip=CKV2_AZURE_41: "Ensure storage account is configured with SAS expiration policy"
  name                             = "pinsstdoclocalplans${local.environment}"
  resource_group_name              = azurerm_resource_group.primary.name
  location                         = module.primary_region.location
  account_tier                     = "Standard"
  account_replication_type         = var.documents_config.account_replication_type
  allow_nested_items_to_be_public  = false
  cross_tenant_replication_enabled = false
  https_traffic_only_enabled       = true
  min_tls_version                  = "TLS1_2"
  public_network_access_enabled    = false

  network_rules {
    default_action = "Deny"
    bypass         = ["AzureServices"]
  }

  tags = local.tags
}

resource "azurerm_private_endpoint" "document_storage" {
  name                = "${local.org}-pe-st-docs-${local.resource_suffix}"
  location            = module.primary_region.location
  resource_group_name = azurerm_resource_group.primary.name
  subnet_id           = azurerm_subnet.main.id

  private_dns_zone_group {
    name                 = "${local.org}-pdns-${local.service_name}-docs-${var.environment}"
    private_dns_zone_ids = [data.azurerm_private_dns_zone.storage.id]
  }

  private_service_connection {
    name                           = "${local.org}-psc-docs-${local.resource_suffix}"
    private_connection_resource_id = azurerm_storage_account.documents.id
    subresource_names              = ["blob"]
    is_manual_connection           = false
  }

  tags = local.tags
}

resource "azurerm_storage_container" "local_planning_documents" {
  #TODO: Logging
  #checkov:skip=CKV2_AZURE_21 Logging not implemented yet
  name                  = "local-planning-documents"
  storage_account_id    = azurerm_storage_account.documents.id
  container_access_type = "private"
}

# Local Plans CI seeds and cleans up the performance document in Test.
resource "azurerm_role_assignment" "performance_documents_contributor" {
  count                = var.environment == "test" ? 1 : 0
  scope                = azurerm_storage_container.local_planning_documents.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = "a65ec751-5eb7-4cf7-8a26-af0a052454ff"
  principal_type       = "ServicePrincipal"
}

resource "azurerm_eventgrid_topic" "document_scan_results" {
  #checkov:skip=CKV_AZURE_192: TODO: Ensure that Azure Event Grid Topic local Authentication is disabled
  #checkov:skip=CKV_AZURE_193: TODO: Ensure public network access is disabled for Azure Event Grid Topic
  name                = "malware-scan-results-${local.resource_suffix}"
  resource_group_name = azurerm_resource_group.primary.name
  location            = module.primary_region.location

  identity {
    type = "SystemAssigned"
  }

  tags = local.tags
}

resource "azurerm_security_center_storage_defender" "document_storage_malware_scanning" {
  storage_account_id = azurerm_storage_account.documents.id

  override_subscription_settings_enabled      = true
  malware_scanning_on_upload_enabled          = true
  malware_scanning_on_upload_cap_gb_per_month = 5000
  scan_results_event_grid_topic_id            = azurerm_eventgrid_topic.document_scan_results.id
  sensitive_data_discovery_enabled            = false
}
