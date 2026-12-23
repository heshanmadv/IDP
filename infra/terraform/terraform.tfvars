# Not secret: this file describes which teams exist. Team names match catalog/org/groups.yaml.
# An empty block {} takes the default quota; set only what differs.
teams = {
  # Room for two Java services (512Mi each) and their updates: during an update,
  # the old and the new copy run at the same time.
  "team-orders" = {
    requests_memory = "1Gi"
    limits_memory   = "2Gi"
    limits_cpu      = "2"
  }

  "team-payments" = {
    max_pods = 8
  }
}
