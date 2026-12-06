# Gestia — SaaS multi-entreprise de gestion commerciale & services

Application de gestion (ventes, services, stock, devis/factures, paiements, dépenses, fournisseurs, rapports), en français, devise **XOF (FCFA)**, fuseau **Africa/Ouagadougou**.

**Stack** : React 19 · TypeScript · Vite · Tailwind CSS v4 · composants de style shadcn/ui · Lucide · Recharts · jsPDF · Supabase (PostgreSQL, Auth, RLS, Realtime) · PWA.

## Mise en route

1. Créez un projet sur [supabase.com](https://supabase.com).
2. **SQL Editor** → collez et exécutez `supabase/schema.sql`.
3. **Authentication → URL Configuration** : ajoutez l'URL de l'application dans *Site URL* / *Redirect URLs* (liens de confirmation et de réinitialisation).
4. Configurez l'application :
   - soit avec des variables d'environnement `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (fichier `.env`) ;
   - soit, au premier lancement, en renseignant l'URL et la clé anon dans l'écran de configuration.
5. `npm install && npm run dev`

### Licences

- Après chaque mise à jour de la base, réexécutez la version actuelle de `supabase/schema.sql` dans le SQL Editor Supabase pour créer ou mettre à jour les tables, les fonctions et les protections de licences.
- Connectez-vous avec `lamiendonaldo179@gmail.com`, puis ouvrez **Gestion des licences** dans le menu du compte (ou `#/admin/licences`) pour générer un code en définissant le nombre de jours et le nombre maximal d’utilisateurs.
- Les codes générés sont consultables et copiables dans la liste **Codes créés**. Les codes créés avant l’ajout de cette fonctionnalité ne peuvent pas être récupérés ; générez-en de nouveaux si nécessaire.
- Dans **Paramètres → Licence**, consultez la durée, le nombre maximal d’utilisateurs, la date d’activation, l’expiration et l’état de l’entreprise courante. La page **Gestion des licences** permet aussi d’attribuer directement ces deux paramètres à une entreprise, de désactiver/réactiver sa licence ou de la supprimer.
- Transmettez le code au client : le propriétaire ou l’administrateur de son entreprise l’active depuis **Licence** (`#/licence`). Le code est à usage unique et sa durée démarre à l’activation.
- Une entreprise sans licence active reste consultable en lecture seule. La base de données refuse également ses écritures tant qu’une licence valide n’a pas été activée et bloque l’ajout de membres au-delà du plafond défini par la licence.

## Architecture

```
src/
  lib/            supabase (client + erreurs FR), format (FCFA, dates), pdf, types/permissions
  contexts/       AuthContext (session, profil, organisations, rôle actif)
  hooks/          useAsync, listes de référence, debounce
  components/ui/  Button, Input, Select, Card, Dialog, Table, Badge, Tabs, Toast… (style shadcn)
  components/     AppLayout (sidebar marine), DateRange, PaymentDialog, CategoryManager
  pages/          Auth, Dashboard, Customers, Products, Services, Sales, Invoices, Finance, Suppliers, Reports, Settings
supabase/schema.sql
```

## Sécurité multi-tenant

- Chaque table métier porte un `organization_id` ; **RLS activée partout**.
- `is_member(org)` / `has_role(org, roles[])` (SECURITY DEFINER) utilisées par toutes les politiques.
- Rôles : `owner`, `admin`, `manager`, `cashier`, `employee`. Les contrôles d'interface ne font que refléter les politiques appliquées en base.
- **Aucune écriture directe** sur `sales`, `sale_items`, `invoices`, `invoice_items`, `quotes`, `quote_items`, `payments`, `stock_movements`, `purchase_orders` : tout passe par des fonctions RPC transactionnelles qui vérifient le rôle, l'appartenance des entités à l'organisation et verrouillent les lignes (`FOR UPDATE`).
- La quantité de stock d'un produit ne peut changer que via `_move_stock` (trigger de protection) → chaque variation crée un `stock_movement` (avant/après).
- **Idempotence** : ventes, paiements, documents et achats acceptent une `idempotency_key` unique par organisation (double clic / ré-essai réseau = une seule opération).
- `audit_logs` alimenté par triggers sur toutes les tables sensibles (lecture owner/admin).
- Notifications automatiques de stock bas (trigger) diffusées en temps réel.

## Règles métier clés

| Règle | Implémentation |
|---|---|
| Vente confirmée ⇒ sortie de stock | `create_sale` / `confirm_sale` |
| Annulation ⇒ réintégration du stock | `cancel_sale`, `cancel_invoice` |
| Factures produits + services | `create_document` (lignes `product` / `service` / `custom`) |
| Devis → facture | `convert_quote_to_invoice` |
| Paiements partiels | `record_payment` (solde contrôlé, statut `unpaid/partial/paid`) |
| Facture d'intervention | `invoice_service_order` |
| Réception fournisseur ⇒ entrée de stock | `receive_purchase_order` |
| Indicateurs réels | `dashboard_stats`, `customer_balances` |
