# ${{ values.name }}

${{ values.description }}

Owned by **${{ values.owner }}**.

## Run locally

```bash
npm start        # http://localhost:3000
npm test
```

## Endpoints

| Path | Description |
|---|---|
| `/` | Service name and greeting |
| `/health` | Health check |

## Docker

```bash
docker build -t ${{ values.name }} .
docker run -p 3000:3000 ${{ values.name }}
```
