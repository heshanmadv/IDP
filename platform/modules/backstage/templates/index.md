# << project.name >>

<< project.description >>

| Service | Address inside the cluster |
|---|---|
<% for s in services %>
| << s.name >> | `http://<< s.fullName >>:<< s.port >>` |
<% endfor %>
