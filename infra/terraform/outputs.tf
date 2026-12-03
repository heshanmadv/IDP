output "team_namespaces" {
  value = sort(keys(kubernetes_namespace_v1.team))
}

output "argocd_chart_version" {
  description = "Put this value into var.argocd_chart_version to pin it."
  value       = helm_release.argocd.version
}

output "argocd_admin_password_command" {
  value = "kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' | base64 -d; echo"
}
