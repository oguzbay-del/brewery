variable "project_id" {
  type        = string
  description = "Google Cloud project that owns the inactive DNS zone."
}

variable "host_ipv4_addresses" {
  description = "IPv4 addresses for the application, API and authentication hosts."
  type = object({
    app  = list(string)
    api  = list(string)
    auth = list(string)
  })
}

variable "mail_authentication" {
  description = "Provider-approved mail records. Leave null until the provider is selected."
  type = object({
    spf = string
    dkim = map(object({
      type  = string
      value = string
    }))
    dmarc = string
  })
  default  = null
  nullable = true
}
