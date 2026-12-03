# Not secret: this file describes which teams exist. Team names match catalog/org/groups.yaml.
# An empty block {} takes the default quota; set only what differs.
teams = {
  "team-orders" = {}

  "team-payments" = {
    max_pods = 8
  }
}
