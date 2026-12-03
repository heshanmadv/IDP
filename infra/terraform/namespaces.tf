resource "kubernetes_namespace_v1" "platform" {
  for_each = var.platform_namespaces

  metadata {
    name = each.key
    labels = {
      "idp.io/managed-by" = "terraform"
      "idp.io/type"       = "platform"
    }
  }
}

resource "kubernetes_namespace_v1" "team" {
  for_each = var.teams

  metadata {
    name = each.key
    labels = {
      "idp.io/managed-by" = "terraform"
      "idp.io/type"       = "team"
      "idp.io/team"       = each.key
    }
  }
}

# Hard ceiling per team, so one team cannot use up the cluster.
resource "kubernetes_resource_quota_v1" "team" {
  for_each = var.teams

  metadata {
    name      = "team-quota"
    namespace = kubernetes_namespace_v1.team[each.key].metadata[0].name
  }

  spec {
    hard = {
      "requests.cpu"    = each.value.requests_cpu
      "requests.memory" = each.value.requests_memory
      "limits.cpu"      = each.value.limits_cpu
      "limits.memory"   = each.value.limits_memory
      "pods"            = each.value.max_pods
    }
  }
}

# Defaults for containers that declare nothing (a quota would otherwise reject them).
resource "kubernetes_limit_range_v1" "team" {
  for_each = var.teams

  metadata {
    name      = "container-defaults"
    namespace = kubernetes_namespace_v1.team[each.key].metadata[0].name
  }

  spec {
    limit {
      type = "Container"
      default = {
        cpu    = "200m"
        memory = "256Mi"
      }
      default_request = {
        cpu    = "50m"
        memory = "64Mi"
      }
    }
  }
}
