variable "kubeconfig_path" {
  description = "Kubeconfig file to use."
  type        = string
  default     = "~/.kube/config"
}

variable "kube_context" {
  description = "Context inside the kubeconfig. Guards against applying to the wrong cluster."
  type        = string
  default     = "kind-idp"
}

variable "platform_namespaces" {
  description = "Namespaces that belong to the platform itself."
  type        = set(string)
  default     = ["argocd", "monitoring", "idp"]
}

variable "teams" {
  description = "One namespace with a quota per team. Add a team here; no other code changes."
  type = map(object({
    requests_cpu    = optional(string, "500m")
    requests_memory = optional(string, "512Mi")
    limits_cpu      = optional(string, "1")
    limits_memory   = optional(string, "1Gi")
    max_pods        = optional(number, 10)
  }))
  default = {}
}

variable "argocd_chart_version" {
  description = "argo-cd Helm chart version. Pinned so a later apply does not upgrade by surprise."
  type        = string
  default     = "10.20.4"
}
