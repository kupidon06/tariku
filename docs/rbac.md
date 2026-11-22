# RBAC TARIKU — rôles, permissions et invitations

## 1. Audit de l’existant

Avant cette évolution, TARIKU disposait déjà de :

- `Museum` et `MuseumMember` avec les rôles `OWNER`, `ADMIN`, `MANAGER`,
  `EDITOR`, `VIEWER` ;
- un début de permissions dans `apps/tariku/permissions.py`
  (`ROLE_PERMISSIONS`, `MuseumMemberPermission`) ;
- une isolation par musée via `museum_ids_for()` et `MuseumMember` ;
- des vérifications métier dans les vues catalogue, CMS, visites et commerce.

Limites corrigées :

- pas de rôle « Conservateur » ni « Responsable billetterie » ;
- pas de catalogue de permissions complet orienté ressources/actions ;
- pas d’invitations : l’ajout d’un membre nécessitait un compte existant ;
- permissions de rôle non personnalisables par musée ;
- vérifications dispersées dans certaines vues ;
- pas de page Équipe fonctionnelle ;
- `MANAGER` était ambigu (mélange administration et opérations).

## 2. Principes

- **Une seule source de vérité** : `apps/tariku/permissions.py`.
- Le frontend masque, le backend refuse.
- Aucune permission n’est déduite d’un champ envoyé par le navigateur.
- Toute ressource est filtrée par l’appartenance active au musée.
- Le propriétaire légal (`Museum.owner`) est protégé.
- Les rôles sont liés au musée via `MuseumMember`, pas au compte global.

## 3. Rôles par défaut

| Rôle | Usage |
|---|---|
| `OWNER` | Accès complet, facturation, suppression, personnalisation des rôles |
| `ADMIN` | Administration opérationnelle, équipe, contenus, réservations, billetterie |
| `EDITOR` | Pages, collections, objets, expositions, publication |
| `CURATOR` | Collections, objets, métadonnées scientifiques, organisation d’expositions |
| `TICKETING` | Billetterie, réservations, validation des billets, statistiques de fréquentation |
| `VIEWER` | Lecture seule |

`MANAGER` est supprimé. La migration `0007_migrate_manager_role` convertit les
anciens membres `MANAGER` en `ADMIN`.

## 4. Catalogue de permissions

### Musée et équipe

```text
museum.view
museum.update
museum.delete
members.view
members.invite
members.remove
members.manage_roles
settings.manage
billing.manage
```

### Site et contenus

```text
pages.view
pages.create
pages.update
pages.delete
pages.publish
content.manage        # compatibilité CMS existante
```

### Collections et objets

```text
collections.view
collections.create
collections.update
collections.delete
objects.view
objects.create
objects.update
objects.delete
```

### Expositions et activités

```text
exhibitions.view
exhibitions.create
exhibitions.update
exhibitions.delete
exhibitions.publish
activities.view
activities.manage
```

### Visites, réservations, billetterie

```text
bookings.view
bookings.manage
visits.view
visits.manage
tickets.view
tickets.create
tickets.validate
ticketing.view
ticketing.manage
checkin.operate
checkin.devices.manage
```

### Pilotage

```text
analytics.view
access.manage
hours.manage
capacity.manage
payments.view
payments.manage
notifications.manage
```

## 5. Permissions par rôle

Les ensembles par défaut sont définis dans `ROLE_PERMISSIONS`.

- `OWNER` : toutes les permissions.
- `ADMIN` : tout sauf `museum.delete`, `billing.manage`, `payments.manage`.
- `EDITOR` : pages, collections, objets, expositions, publication, analytics.
- `CURATOR` : collections/objets/expositions en lecture et écriture (sans
  suppression), pages en lecture, analytics.
- `TICKETING` : billets, réservations, demandes de visite, activités en lecture,
  paiements en lecture, contrôle d’entrée, analytics.
- `VIEWER` : lecture seule des contenus, réservations, billets, analytics et
  équipe.

Un propriétaire peut personnaliser les permissions d’un rôle **pour son musée**
via `MuseumRolePermission` (surcharges accordées/refusées). Le rôle `OWNER`
n’est jamais modifiable. Les permissions explicites d’un membre
(`MuseumMemberPermission`) restent additives.

## 6. Invitations

Modèle : `MuseumInvitation`.

Statuts : `PENDING`, `ACCEPTED`, `EXPIRED`, `REVOKED`.

Sécurité :

- token aléatoire `secrets.token_urlsafe(32)` ;
- seul le hash SHA-256 est stocké ;
- expiration configurable (`TARIKU_INVITATION_TTL_DAYS`, 7 jours par défaut) ;
- une seule invitation active par musée + email ;
- vérification de l’email du compte qui accepte ;
- token à usage unique ;
- rotation du token lors d’un renvoi ;
- révocation ;
- verrouillage de la ligne à l’acceptation (`select_for_update`).

Workflow :

1. Owner/Admin invite une adresse email avec un rôle autorisé.
2. Un email contenant `/invite/<token>` est envoyé.
3. Le destinataire ouvre le lien.
4. S’il a déjà un compte, il se connecte puis accepte.
5. Sinon, il crée son compte sur la page d’invitation puis accepte.
6. Le membership est créé ou réactivé avec le rôle prévu.
7. L’invitation passe `ACCEPTED`.

En développement, `EMAIL_BACKEND` utilise la console. Pour tester sans email,
`TARIKU_INVITATION_DEBUG_RETURN_TOKEN=1` renvoie `accept_url` dans la réponse
d’invitation. En production, configurer un backend SMTP et laisser cette option
à `0`.

## 7. API

### Équipe

```text
GET    /api/v1/tariku/museums/{id}/members/
PATCH  /api/v1/tariku/museums/{id}/members/{member_id}/
DELETE /api/v1/tariku/museums/{id}/members/{member_id}/
```

- `GET` : `members.view`.
- `PATCH` : `members.manage_roles` + hiérarchie.
- `DELETE` : `members.remove` + hiérarchie.
- Le propriétaire ne peut jamais être modifié ni retiré.
- Un Admin ne peut pas modifier/retirer un autre Admin ni le propriétaire.
- Un membre ne peut pas modifier son propre accès.

### Invitations

```text
GET  /api/v1/tariku/museums/{id}/invitations/
POST /api/v1/tariku/museums/{id}/invitations/
POST /api/v1/tariku/museums/{id}/invitations/{invitation_id}/resend/
POST /api/v1/tariku/museums/{id}/invitations/{invitation_id}/revoke/
```

- Création/renvoi : `members.invite`.
- Révocation : `members.remove`.
- Rôles attribuables :
  - Owner → Admin, Editor, Curator, Ticketing, Viewer ;
  - Admin → Editor, Curator, Ticketing, Viewer ;
  - jamais Owner.

### Rôles

```text
GET /api/v1/tariku/museums/{id}/roles/
PUT /api/v1/tariku/museums/{id}/roles/{role}/permissions/
```

- `GET` : `members.view`, renvoie les rôles, permissions effectives et catalogue.
- `PUT` : propriétaire uniquement, rôle `OWNER` interdit.

### Public

```text
GET  /api/v1/tariku/public/invitations/{token}/
POST /api/v1/tariku/public/invitations/{token}/accept/
```

- `GET` : aperçu (musée, rôle, email, expiration, compte existant).
- `POST` : acceptation.
  - Utilisateur connecté : l’email doit correspondre.
  - Compte existant mais non connecté : `401 login_required`.
  - Nouveau compte : `password` + `display_name`.
  - Succès : membership + tokens JWT pour le nouvel utilisateur.

## 8. Frontend

Routes :

- `/backoffice/museums/:museumId/team` : équipe, invitations, rôles.
- `/invite/:token` : acceptation publique.
- `/login?next=/invite/...` : connexion puis retour à l’invitation.
- `/register?next=...&email=...` : création de compte avec retour.

La navigation latérale utilise `museum.permissions` renvoyé par l’API pour
masquer les sections non autorisées (`objects.view`, `pages.view`,
`visits.view`, `bookings.view`, `members.view`, etc.). Le backend reste
l’autorité finale.

## 9. Tests

Backend :

```bash
cd tariku
python3 manage.py test apps.tariku apps.cms apps.visits apps.commerce
```

Couvre notamment :

- création de musée et rôle Owner ;
- invitation d’un nouvel utilisateur et acceptation ;
- invitation d’un utilisateur existant (connexion requise) ;
- email différent ;
- doublon d’invitation ;
- expiration et révocation ;
- modification de rôle ;
- protection du propriétaire et des admins ;
- isolation entre deux musées ;
- personnalisation des permissions de rôle ;
- non-régression catalogue, CMS, visites et commerce.

Frontend :

```bash
cd tariku/frontend
npm run build
```

## 10. Limites connues

- Les rôles personnalisés (création de nouveaux rôles) ne sont pas encore
  exposés : les six rôles par défaut sont personnalisables en permissions.
- Les permissions explicites par membre existent en base mais ne sont pas
  encore éditables dans l’interface.
- L’envoi d’email dépend du backend configuré ; en développement, il écrit dans
  la console.
- Aucun journal d’audit dédié aux changements de rôle n’a été ajouté dans cette
  itération.
- Les permissions `exhibitions.*` sont prêtes pour le futur module expositions ;
  les écrans correspondants ne sont pas encore présents.
