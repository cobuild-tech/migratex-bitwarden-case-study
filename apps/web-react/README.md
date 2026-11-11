# web-react

The React shell for the Bitwarden web vault, and the end state of the Angular → React
migration (see `.migration/plan.md`). Until unit u31 it renders an empty page; migrated
screens run inside the Angular web app through the coexistence bridge.

```
npx nx serve web-react   # http://localhost:8090
npx nx build web-react   # dist/apps/web-react
```
