# variables should be sorted A-Z

variable "alerts_enabled" {
  description = "Whether to enable Azure Monitor alerts"
  type        = string
  default     = true
}

variable "apps_config" {
  description = "Config for the apps"
  type = object({
    app_service_plan = object({
      sku                      = string
      per_site_scaling_enabled = bool
      worker_count             = number
      zone_balancing_enabled   = bool
    })
    node_environment         = string
    private_endpoint_enabled = bool

    auth = object({
      client_id                = string
      group_application_access = string
    })

    entra = object({
      group_ids = object({
        case_officers = string
        inspectors    = string
      })
    })

    functions_node_version = number

    logging = object({
      level = string
    })

    redis = object({
      capacity = number
      family   = string
      sku_name = string
    })

    managed_redis = object({
      sku_name                  = string
      high_availability_enabled = bool
      rdb_backup_frequency      = string
    })
  })
}

variable "auth_config_portal" {
  description = "Config for the azure authentication local plans portal"
  type = object({
    auth_enabled   = bool
    auth_client_id = string
    application_id = string
  })
}

variable "common_config" {
  description = "Config for the common resources, such as action groups"
  type = object({
    resource_group_name = string
    action_group_names = object({
      iap      = string
      its      = string
      info_sec = string
    })
  })
}

variable "clarity_id" {
  description = "Microsoft Clarity id for portal app (per-environment)"
  type        = string
  default     = ""
}

variable "google_analytics_id" {
  description = "Google Analytics measurement id for portal app (per-environment)"
  type        = string
  default     = ""
}

variable "manage_clarity_id" {
  description = "Microsoft Clarity id for manage app (per-environment)"
  type        = string
  default     = ""
}

variable "manage_google_analytics_id" {
  description = "Google Analytics measurement id for manage app (per-environment)"
  type        = string
  default     = ""
}

variable "documents_config" {
  description = "Config for document blob storage"
  type = object({
    # https://registry.terraform.io/providers/hashicorp/azurerm/latest/docs/resources/storage_account#account_replication_type
    account_replication_type = string
  })
}

variable "environment" {
  description = "The name of the environment in which resources will be deployed"
  type        = string
}

variable "front_door_config" {
  description = "Config for the frontdoor in tooling subscription"
  type = object({
    name        = string
    rg          = string
    ep_name     = string
    use_tooling = bool
  })
}

variable "gov_notify" {
  description = "IDs for Gov Notify template"
  type = object({
    templates = object({
      auth_id                       = string
      case_created                  = string
      gw2_submission_id             = string
      gw2_assessor_updated_assessor = string
      gw2_assessor_updated_lpa      = string
      gw2_workshop_inspector        = string
      gw2_workshop_lpa              = string
      gw2_workshop_agenda           = string
      gw2_report_uploaded           = string
      gw3_assessor_updated_assessor = string
      gw3_assessor_updated_lpa      = string
      gw3_passed                    = string
      gw3_resubmission_required     = string
      gw3_submission_id             = string
      gw3_submission_co_id          = string
      gw3_resubmission_id           = string
      gw3_resubmission_co_id        = string
      appointedInspectorNotifyId    = string
      appointedInspectorLpaNotifyId = string
      examinationOutcomeSoundId     = string
      examinationOutcomeUnsoundId   = string
    })
  })
}

variable "health_check_eviction_time_in_min" {
  description = "The eviction time in minutes for the health check"
  type        = number
  default     = 10
}

variable "monitoring_config" {
  description = "Config for monitoring"
  type = object({
    app_insights_web_test_enabled        = bool
    manage_app_insights_web_test_enabled = bool
    log_daily_cap                        = number
  })
}

variable "sql_config" {
  description = "Config for SQL Server and DB"
  type = object({
    admin = object({
      login_username = string
      object_id      = string
    })
    sku_name    = string
    max_size_gb = number
    retention = object({
      audit_days             = number
      short_term_days        = number
      long_term_weekly       = string
      long_term_monthly      = string
      long_term_yearly       = string
      long_term_week_of_year = number
    })
  })
}


# tflint-ignore: terraform_unused_declarations
variable "tags" {
  description = "A collection of tags to assign to taggable resources"
  type        = map(string)
  default     = {}
}

variable "tooling_config" {
  description = "Config for the tooling subscription resources"
  type = object({
    container_registry_name = string
    container_registry_rg   = string
    network_name            = string
    network_rg              = string
    subscription_id         = string
  })
}

variable "vnet_config" {
  description = "VNet configuration"
  type = object({
    address_space                       = string
    apps_subnet_address_space           = string
    main_subnet_address_space           = string
    secondary_address_space             = string
    secondary_apps_subnet_address_space = string
    secondary_subnet_address_space      = string
  })
}

variable "waf_rate_limits" {
  description = "Config for rate limits"
  type = object({
    enabled             = bool
    duration_in_minutes = number
    threshold           = number
  })
}
variable "web_domains" {
  description = "value for web domain"
  type = object({
    manage = string
    portal = string
  })
}

variable "odw_config" {
  description = "Config for ODW resources - Service Bus integration"
  type = object({
    network_resource_group_name = string
    network_name                = string
    subscription_id             = string
    resource_group_name         = string
    service_bus_name            = string
  })
  default = null
}