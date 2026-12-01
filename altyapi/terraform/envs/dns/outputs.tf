output "name_servers" {
  description = "Name servers for owner review only. Cloudflare remains authoritative."
  value       = module.dns.name_servers
}
