# TARIKU — Moteur de musées, visites et réservations

> **Statut : MVP intégré et fonctionnel.**
> Cette conception a été suivie d’une première implémentation backend + frontend.
> Les éléments avancés restent listés dans les limites.
>
> Le design du module CMS est séparé dans [`docs/cms-design.md`](./docs/cms-design.md).

## 1. Audit de l’existant

TARIKU disposait déjà de :

- une architecture Django 6 / DRF / SimpleJWT ;
- un frontend React/Vite/Tailwind avec un design system neutre ;
- des musées multi-établissements, membres et rôles ;
- un catalogue d’œuvres, collections, médias et recherche visuelle AR ;
- un service vision FastAPI/ONNX séparé ;
- PostgreSQL en Docker, SQLite en local ;
- des analytics de contenu (`ArtworkVisit` : scans AR, fiches, médias).

Il manquait : accès configurables, horaires, capacité, créneaux, demandes de
visite, activités, billetterie, réservations, tickets, paiements et contrôle
d’entrée.

Le moteur a été ajouté sans réécrire le catalogue ni l’AR.

## 2. Architecture implémentée

```text
apps/tariku     Musée, membres, catalogue, AR, analytics, paramètres
apps/visits       Accès, horaires, capacité, créneaux, demandes, activités
apps/commerce     Réservations, billetterie, tickets, paiements, check-in
apps/cms          CMS séparé (hors périmètre réservations)
```

### Découpage

- `AccessPolicy` : modes activables indépendamment.
- `OpeningHours` / `SpecialOpeningHours` : horaires réguliers et exceptions.
- `CapacityRule` / `AdmissionSlot` : quotas et créneaux générés.
- `VisitRequest` + dates alternatives + historique : rendez-vous et groupes.
- `Activity` + `ActivitySession` + `Guide` : excursions, visites, événements.
- `TicketCategory` / `TicketType` : catégories et tarifs configurables.
- `Booking` / `BookingItem` / `GroupBooking` / `BookingParticipant`.
- `Ticket` / `TicketValidation` : QR unique, usage unique.
- `Payment` / `Refund` / `Invoice` : socle finance.
- `CheckInDevice` / `CheckIn` / `CheckInLog` : socle contrôle d’accès.
- `MuseumSettings` : fuseau, devise, préfixes, politiques.
- `MuseumMemberPermission` : permissions fines par domaine.

## 3. Modes d’accès

Chaque musée active librement :

| Mode | Implémentation |
|---|---|
| A — Accès libre | `free_access_enabled`, informations publiques |
| B — Rendez-vous | `VisitRequest` avec validation staff |
| C — Billetterie | créneaux, types de billets, réservation, ticket |
| D — Excursions / visites | `Activity` + `ActivitySession` |
| E — Groupes | `VisitRequest` de type groupe + conversion |
| F — Événements | `Activity.kind` événement/exposition |

Une demande n’est **jamais** une réservation confirmée.

## 4. Parcours implémentés

### Visiteur

1. Fiche publique `/m/:slug` : présentation, horaires, tarifs, activités.
2. CTA dynamiques selon l’AccessPolicy :
   - réserver un billet ;
   - demander une visite ;
   - demande de groupe ;
   - voir les activités ;
   - expérience AR.
3. Billetterie : date → créneau → billets → coordonnées → réservation.
4. Activité : session → participants → coordonnées → inscription.
5. Suivi : `/m/:slug/bookings/:reference?token=...` avec QR codes.
6. L’AR existante est conservée sur `/m/:slug/ar`.

### Staff

- Tableau de bord : réservations du jour, visiteurs attendus, demandes en
  attente, billets vendus, revenus, prochaines activités.
- Accès & horaires : modes, horaires, capacité.
- Demandes : accepter, refuser, convertir.
- Réservations : détail, paiement manuel, annulation.
- Activités : création, sessions, publication.
- Billetterie : catégories et types de billets.
- Contrôle d’entrée : validation d’un code, refus d’un deuxième scan.

## 5. Règles métier

- Les créneaux sont générés depuis les horaires et les règles de capacité.
- Une réservation vérifie la capacité sous transaction et `select_for_update`.
- Le paiement manuel confirme une réservation en attente.
- Une réservation gratuite est confirmée directement.
- Un ticket est unique, lié à une réservation et validable une seule fois.
- Un ticket expiré, annulé, remboursé ou d’un autre musée est refusé.
- Une demande en attente ne bloque pas la capacité par défaut.
- Les horaires exceptionnels remplacent les horaires habituels.
- Les montants sont en `Decimal`, devise unique par musée.
- Aucun paiement carte réel n’est simulé.

## 6. Permissions

Rôles : `OWNER`, `ADMIN`, `MANAGER`, `EDITOR`, `VIEWER`.

Permissions fines : `access.manage`, `hours.manage`, `capacity.manage`,
`visits.manage`, `activities.manage`, `bookings.manage`, `ticketing.manage`,
`payments.manage`, `checkin.operate`, `analytics.view`.

- `OWNER`/`ADMIN` : tous les droits.
- `MANAGER` : opérations, sans finance/équipe.
- `EDITOR` : contenu.
- `VIEWER` : lecture.
- `MuseumMemberPermission` permet un droit supplémentaire ponctuel.

## 7. API principale

### Public

```text
GET  /api/v1/tariku/public/museums/:slug/booking-info/
GET  /api/v1/tariku/public/museums/:slug/availability/?date=
POST /api/v1/tariku/public/museums/:slug/visit-requests/
POST /api/v1/tariku/public/museums/:slug/bookings/
GET  /api/v1/tariku/public/bookings/:reference/?token=
POST /api/v1/tariku/public/bookings/:reference/cancel/
```

### Staff

```text
GET/PUT  /api/v1/tariku/access-policy/?museum=
GET/PATCH /api/v1/tariku/opening-hours/
GET/PATCH /api/v1/tariku/admission-slots/
GET/POST /api/v1/tariku/visit-requests/
POST     /api/v1/tariku/visit-requests/:id/approve/
POST     /api/v1/tariku/visit-requests/:id/reject/
POST     /api/v1/tariku/visit-requests/:id/convert-to-booking/
GET/POST /api/v1/tariku/activities/
GET/POST /api/v1/tariku/activity-sessions/
GET/POST /api/v1/tariku/ticket-categories/
GET/POST /api/v1/tariku/ticket-types/
GET      /api/v1/tariku/bookings/
POST     /api/v1/tariku/bookings/:id/mark-paid/
POST     /api/v1/tariku/bookings/:id/cancel/
POST     /api/v1/tariku/check-in/validate/
GET      /api/v1/tariku/booking-dashboard/
```

## 8. Interfaces

### Publiques

- `/m/:museumSlug` : fiche musée.
- `/m/:museumSlug/ar` : expérience AR.
- `/m/:museumSlug/visit` : demande rendez-vous/groupe.
- `/m/:museumSlug/tickets` : billetterie.
- `/m/:museumSlug/activities/:slug` : sessions et inscription.
- `/m/:museumSlug/bookings/:reference` : billets et QR.

### Back-office

- Accès & horaires.
- Demandes.
- Réservations.
- Activités.
- Billetterie.
- Contrôle d’entrée.
- Dashboard enrichi.

## 9. Tests

Tests backend ajoutés :

- réservation billet → paiement manuel → check-in ;
- refus du deuxième scan ;
- capacité dépassée → `409` ;
- demande de visite non confirmée → approbation → conversion ;
- isolation multi-musées ;
- permissions existantes et analytics.
- parcours de démonstration seedés.

## 10. Limites actuelles

- Notifications email/SMS/push non encore branchées.
- Prestataire de paiement réel non intégré ; paiement manuel uniquement.
- Devis, acomptes, remboursements partiels et factures PDF à finaliser.
- Participants nommés avancés et listes de groupe à compléter.
- Check-in caméra et terminaux hors ligne à ajouter.
- Tests de concurrence PostgreSQL et E2E navigateur à compléter.
- Import SQLite → PostgreSQL Docker non automatisé.

## 11. Prochaines étapes

1. Notifications outbox + email.
2. Devis/acomptes/remboursements et factures.
3. Check-in caméra et devices.
4. Tests de concurrence PostgreSQL.
5. Import de données et audit complet.
6. Finalisation UX des parcours groupes/événements.
