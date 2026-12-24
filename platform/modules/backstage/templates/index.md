# << project.name >>

<< project.description >>

| Service | Address << 'on the VM' if requirements.target == 'vm' else 'inside the cluster' >> |
|---|---|
<% for s in services %>
| << s.name >> | `http://<< '127.0.0.1' if requirements.target == 'vm' else s.fullName >>:<< s.port >>` |
<% endfor %>
