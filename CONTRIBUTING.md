# Contributing to Cafteria

Thank you for contributing to **Cafteria — College Canteen Ordering & Management Platform**!

---

## Author & Copyright

* **Developer:** Shibili Aman TK
* **Website:** [www.shibili.xyz](https://www.shibili.xyz)
* **GitHub:** [github.com/LordSA](https://github.com/LordSA)
* **Copyright:** © 2026 **Shibili Aman TK**. All rights reserved under the license terms below.

---

## License & Usage Restrictions

This repository is governed by a **Proprietary License (All Rights Reserved)** — see the [LICENSE](LICENSE) file for the complete legal notice.

* **Restricted Actions:** Copying, modifying, editing, reproducing, publishing, distributing, sublicensing, or creating derivative works of this software or its assets is **strictly prohibited** without prior express written permission from **Shibili Aman TK**.
* **Authorized Contributions Only:** External contributions are accepted solely by explicit invitation or approved pull requests on this official repository. By submitting an approved contribution, you agree that all submitted code becomes part of the repository under **Shibili Aman TK**'s sole copyright and **All Rights Reserved** proprietary terms.

```text
PROPRIETARY LICENSE — ALL RIGHTS RESERVED

Copyright (c) 2026 Shibili Aman TK
Developer : Shibili Aman TK
Website   : https://www.shibili.xyz
GitHub    : https://github.com/LordSA

No part of this software, source code, schemas, assets, or documentation may
be copied, modified, edited, published, distributed, or used without the prior
express written permission of the copyright holder (Shibili Aman TK).
```

---

## Repository Architecture & Rules

Before making any code changes, contributors **MUST** read [AGENTS.md](AGENTS.md), [project_memory.md](project_memory.md), and [design.md](design.md).

1. **Zero Monorepo Workspaces:** `customer/`, `admin/`, and `backend/` are strictly independent applications with isolated `package.json` dependencies. Do not introduce npm/yarn/pnpm workspaces, Turborepo, or Nx.
2. **Strict Frontend-Backend Decoupling:** Never create Next.js `/api/*` server routes or direct database mutations inside `customer/` or `admin/`. All business logic and privileged operations belong exclusively in `backend/`.
3. **Static Export Only:** Both Next.js apps must remain compatible with `output: 'export'` for Cloudflare Pages deployment.
4. **Zero-Comment Source Code Policy:** Scan modified `.ts`, `.tsx`, `.js`, and `.css` files before committing and remove all explanatory/header/JSX comments (`//`, `/* */`, `{/* */}`), preserving only tool-required directives.
5. **Documentation Sync:** Every change must update [project_memory.md](project_memory.md), [design.md](design.md) (if styles/layouts change), [changelogs.md](changelogs.md), and [README.md](README.md) (if setup/deps change).

---

## Development & Pull Request Workflow

1. **Fork & Branch:**
   ```bash
   git checkout -b feat/your-feature-name
   ```
2. **Install Dependencies Independently:**
   ```bash
   cd backend && npm install && cd ..
   cd customer && npm install && cd ..
   cd admin && npm install && cd ..
   ```
3. **Local Ports:**
   * `customer/` -> `http://localhost:3000`
   * `admin/` -> `http://localhost:3001`
   * `backend/` -> `http://localhost:8787`
4. **Database Changes:** Mirror every new SQL migration across `backend/migrations/`, `supabase/migrations/`, and `supabase/complete_setup.sql`.
5. **Run Verification Checks Before Opening a PR:**
   ```bash
   npm --prefix backend run typecheck
   npm --prefix backend test
   npm --prefix customer run typecheck
   npm --prefix customer run build
   npm --prefix admin run typecheck
   npm --prefix admin run build
   ```
6. **Submit Pull Request:** Describe what changed, link any modified routes or migrations, and confirm all checks pass.
