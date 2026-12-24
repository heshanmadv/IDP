# Not secret: this file describes which teams exist. Team names match catalog/org/groups.yaml.
# An empty block {} takes the default quota; set only what differs.
teams = {
  # Room for two Java services (512Mi each), a database (256Mi) and updates: during an
  # update, the old and the new copy run at the same time.
  "team-orders" = {
    requests_memory = "1280Mi"
    limits_memory   = "2560Mi"
    limits_cpu      = "2500m"
  }

  "team-payments" = {
    max_pods = 8
  }
}
