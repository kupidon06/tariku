export const BUILDER_DEVICES = [
  { id: "desktop", name: "Desktop", width: "" },
  { id: "tablet", name: "Tablet", width: "768px" },
  { id: "mobile", name: "Mobile", width: "375px" },
];

export const BASE_CSS = `/* tariku-base */
:root { --cms-ink:#2b2a26; --cms-muted:#77756f; --cms-line:#e5e4df; --cms-soft:#f7f7f4; }
.cms-section { padding: 56px 24px; }
.cms-container { max-width: 1120px; margin: 0 auto; }
.cms-hero { padding: 72px 24px 80px; background: #f7f7f4; }
.cms-hero-inner { max-width: 860px; margin: 0 auto; }
.cms-kicker { margin: 0; font-size: 11px; font-weight: 800; letter-spacing: .18em; text-transform: uppercase; color: #77756f; }
.cms-hero h1 { margin: .6rem 0 1rem; font-size: clamp(2.4rem, 6vw, 4.8rem); line-height: 1.04; letter-spacing: -.05em; font-weight: 800; }
.cms-lead { max-width: 660px; margin: 0; font-size: 18px; line-height: 1.65; color: #68665f; }
.cms-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 28px; }
.cms-button { display: inline-flex; align-items: center; justify-content: center; padding: 12px 18px; border-radius: 12px; background: #2b2a26; color: #fff; text-decoration: none; font-size: 13px; font-weight: 700; }
.cms-button.ghost { background: #ecebe6; color: #2b2a26; }
.cms-grid { display: grid; gap: 14px; grid-template-columns: repeat(3, minmax(0, 1fr)); }
.cms-grid.two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.cms-card { border: 1px solid #e5e4df; border-radius: 18px; padding: 22px; background: #fafaf8; }
.cms-card h2, .cms-card h3 { margin: 12px 0 8px; letter-spacing: -.03em; }
.cms-card p { margin: 0; color: #77756f; font-size: 13px; line-height: 1.6; }
.cms-card .number { font-size: 11px; font-weight: 800; color: #99978f; }
.cms-divider { height: 1px; background: #e5e4df; margin: 32px 0; }
.cms-spacer { height: 48px; }
.cms-museum-placeholder { border: 1px dashed #d8d6cf; border-radius: 16px; padding: 28px; background: #fbfbf9; color: #77756f; text-align: center; font-size: 13px; }
.cms-museum-placeholder strong { display: block; color: #2b2a26; font-size: 15px; margin-bottom: 4px; }
.cms-container img, .cms-container video { max-width: 100%; height: auto; border-radius: 16px; }
.cms-card .cms-actions { justify-content: center; }
.cms-quote { margin: 0; border-left: 3px solid #2b2a26; padding-left: 18px; font-size: 20px; line-height: 1.5; }
.cms-site-header { padding: 22px 24px; border-bottom: 1px solid #e5e4df; display: flex; justify-content: space-between; align-items: center; max-width: 1120px; margin: 0 auto; }
.cms-site-footer { padding: 28px 24px; border-top: 1px solid #e5e4df; color: #77756f; font-size: 12px; }
@media (max-width: 760px) { .cms-grid, .cms-grid.two { grid-template-columns: 1fr; } .cms-hero { padding: 48px 20px; } }
`;

export const DEFAULT_HTML = `<section class="cms-hero"><div class="cms-hero-inner"><p class="cms-kicker">Musée</p><h1>Votre musée, en ligne.</h1><p class="cms-lead">Commencez à construire votre site avec les blocs de la bibliothèque.</p><div class="cms-actions"><a class="cms-button" href="/backoffice">Découvrir</a></div></div></section>`;

const icon = (path: string) =>
  `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.5">${path}</svg>`;

export const BUILDER_BLOCKS = [
  {
    id: "section",
    label: "Section",
    category: "Structure",
    media: icon('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/>'),
    content: '<section class="cms-section"><div class="cms-container"><p>Votre section</p></div></section>',
  },
  {
    id: "container",
    label: "Conteneur",
    category: "Structure",
    media: icon('<rect x="4" y="4" width="16" height="16" rx="2"/>'),
    content: '<div class="cms-container"><p>Conteneur</p></div>',
  },
  {
    id: "grid-2",
    label: "2 colonnes",
    category: "Structure",
    media: icon('<rect x="3" y="4" width="8" height="16" rx="1"/><rect x="13" y="4" width="8" height="16" rx="1"/>'),
    content: '<div class="cms-section"><div class="cms-container"><div class="cms-grid two"><article class="cms-card"><h2>Colonne 1</h2><p>Contenu.</p></article><article class="cms-card"><h2>Colonne 2</h2><p>Contenu.</p></article></div></div></div>',
  },
  {
    id: "grid-3",
    label: "3 colonnes",
    category: "Structure",
    media: icon('<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="16" rx="1"/><rect x="17" y="4" width="4" height="16" rx="1"/>'),
    content: '<div class="cms-section"><div class="cms-container"><div class="cms-grid"><article class="cms-card"><h3>01</h3><h2>Colonne 1</h2><p>Contenu.</p></article><article class="cms-card"><h3>02</h3><h2>Colonne 2</h2><p>Contenu.</p></article><article class="cms-card"><h3>03</h3><h2>Colonne 3</h2><p>Contenu.</p></article></div></div></div>',
  },
  {
    id: "divider",
    label: "Séparateur",
    category: "Structure",
    media: icon('<path d="M3 12h18"/>'),
    content: '<div class="cms-container"><div class="cms-divider"></div></div>',
  },
  {
    id: "spacer",
    label: "Espace",
    category: "Structure",
    media: icon('<rect x="3" y="9" width="18" height="6" rx="1" stroke-dasharray="3 2"/>'),
    content: '<div class="cms-spacer"></div>',
  },
  {
    id: "heading",
    label: "Titre",
    category: "Contenu",
    media: icon('<path d="M5 5h14M12 5v14M5 19h14"/>'),
    content: '<div class="cms-section"><div class="cms-container"><h2>Titre de section</h2></div></div>',
  },
  {
    id: "paragraph",
    label: "Paragraphe",
    category: "Contenu",
    media: icon('<path d="M4 6h16M4 10h16M4 14h10M4 18h14"/>'),
    content: '<div class="cms-section"><div class="cms-container"><p>Écrivez votre paragraphe ici.</p></div></div>',
  },
  {
    id: "image",
    label: "Image",
    category: "Contenu",
    media: icon('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m3 17 5-5 4 4 3-3 6 6"/>'),
    content: '<div class="cms-section"><div class="cms-container"><img src="https://placehold.co/1200x700/f1f1ef/2b2a26?text=Image" alt="Image" style="max-width:100%;border-radius:16px;"/></div></div>',
  },
  {
    id: "video",
    label: "Vidéo",
    category: "Contenu",
    media: icon('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>'),
    content: '<div class="cms-section"><div class="cms-container"><video controls src="" style="width:100%;border-radius:16px;background:#111;"></video></div></div>',
  },
  {
    id: "button",
    label: "Bouton",
    category: "Contenu",
    media: icon('<rect x="3" y="8" width="18" height="8" rx="4"/><path d="M8 12h8"/>'),
    content: '<div class="cms-section"><div class="cms-container"><a class="cms-button" href="#">Mon bouton</a></div></div>',
  },
  {
    id: "quote",
    label: "Citation",
    category: "Contenu",
    media: icon('<path d="M7 8h4v5H7zM13 8h4v5h-4z"/><path d="M7 15c0 2 1 3 3 3M13 15c0 2 1 3 3 3"/>'),
    content: '<div class="cms-section"><div class="cms-container"><blockquote style="border-left:3px solid #2b2a26;padding-left:18px;font-size:20px;">Une citation inspirante.</blockquote></div></div>',
  },
  {
    id: "header",
    label: "Header",
    category: "Navigation",
    media: icon('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M7 6.5h.01M10 6.5h.01"/>'),
    content: '<header class="cms-site-header"><strong>Musée</strong><nav><a href="#">Accueil</a> · <a href="#">Collections</a> · <a href="#">Contact</a></nav></header>',
  },
  {
    id: "footer",
    label: "Footer",
    category: "Navigation",
    media: icon('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 15h18"/>'),
    content: '<footer class="cms-site-footer"><div class="cms-container">© 2026 Musée — Tous droits réservés.</div></footer>',
  },
  {
    id: "hero",
    label: "Hero",
    category: "Marketing",
    media: icon('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10M7 13h7"/>'),
    content: '<section class="cms-hero"><div class="cms-hero-inner"><p class="cms-kicker">À la une</p><h1>Une expérience à vivre.</h1><p class="cms-lead">Présentez l’événement, l’exposition ou l’actualité principale du musée.</p><div class="cms-actions"><a class="cms-button" href="#">En savoir plus</a></div></div></section>',
  },
  {
    id: "features",
    label: "Fonctionnalités",
    category: "Marketing",
    media: icon('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h4M7 12h4M7 16h4M14 8h3M14 12h3M14 16h3"/>'),
    content: '<section class="cms-section"><div class="cms-container"><div class="cms-grid"><article class="cms-card"><span class="number">01</span><h2>Découvrir</h2><p>Expliquez la première promesse.</p></article><article class="cms-card"><span class="number">02</span><h2>Explorer</h2><p>Expliquez la deuxième promesse.</p></article><article class="cms-card"><span class="number">03</span><h2>Partager</h2><p>Expliquez la troisième promesse.</p></article></div></div></section>',
  },
  {
    id: "cta",
    label: "Appel à l’action",
    category: "Marketing",
    media: icon('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 12h8M13 9l3 3-3 3"/>'),
    content: '<section class="cms-section"><div class="cms-container"><div class="cms-card" style="text-align:center;"><h2>Prêt à venir nous voir ?</h2><p>Ajoutez ici votre appel à l’action.</p><div class="cms-actions" style="justify-content:center;"><a class="cms-button" href="#">Réserver</a></div></div></div></section>',
  },
  {
    id: "stats",
    label: "Chiffres",
    category: "Marketing",
    media: icon('<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>'),
    content: '<section class="cms-section"><div class="cms-container"><div class="cms-grid"><article class="cms-card"><h2>120</h2><p>œuvres exposées</p></article><article class="cms-card"><h2>8</h2><p>collections</p></article><article class="cms-card"><h2>24k</h2><p>visiteurs par an</p></article></div></div></section>',
  },
  {
    id: "museum-hero",
    label: "Museum Hero",
    category: "Musée",
    media: icon('<path d="m3 9 9-5 9 5v11H3z"/><path d="M8 20v-6h8v6"/>'),
    content: '<section class="cms-hero"><div class="cms-hero-inner"><p class="cms-kicker">Musée</p><h1>Bienvenue au musée.</h1><p class="cms-lead">Une introduction forte pour accueillir vos visiteurs.</p><div class="cms-actions"><a class="cms-button" href="#">Préparer sa visite</a></div></div></section>',
  },
  {
    id: "museum-collections",
    label: "Collections dynamiques",
    category: "Musée",
    media: icon('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h10M7 16h6"/>'),
    content: '<section class="cms-section"><div class="cms-container"><div class="cms-museum-placeholder" data-cms-dynamic="museum.collections" data-limit="6"><strong>Collections du musée</strong>Contenu dynamique — les collections publiées seront affichées ici.</div></div></section>',
  },
  {
    id: "museum-object",
    label: "Objet / œuvre",
    category: "Musée",
    media: icon('<rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="9" r="2.5"/><path d="M8 18h8"/>'),
    content: '<section class="cms-section"><div class="cms-container"><div class="cms-grid two"><div class="cms-card"><img src="https://placehold.co/700x500/f1f1ef/2b2a26?text=Oeuvre" alt="Oeuvre" style="width:100%;border-radius:12px;"/></div><article class="cms-card"><p class="cms-kicker">Objet</p><h2>Titre de l’œuvre</h2><p>Une œuvre à mettre en avant.</p></article></div></div></section>',
  },
  {
    id: "museum-gallery",
    label: "Galerie",
    category: "Musée",
    media: icon('<rect x="3" y="4" width="7" height="7" rx="1"/><rect x="14" y="4" width="7" height="7" rx="1"/><rect x="3" y="13" width="7" height="7" rx="1"/><rect x="14" y="13" width="7" height="7" rx="1"/>'),
    content: '<section class="cms-section"><div class="cms-container"><div class="cms-grid"><img src="https://placehold.co/600x400/f1f1ef/2b2a26?text=1" alt="Image 1" style="width:100%;border-radius:12px;"/><img src="https://placehold.co/600x400/f1f1ef/2b2a26?text=2" alt="Image 2" style="width:100%;border-radius:12px;"/><img src="https://placehold.co/600x400/f1f1ef/2b2a26?text=3" alt="Image 3" style="width:100%;border-radius:12px;"/></div></div></section>',
  },
  {
    id: "museum-visit",
    label: "Informations de visite",
    category: "Musée",
    media: icon('<circle cx="12" cy="12" r="9"/><path d="M12 8v4l3 2"/>'),
    content: '<section class="cms-section"><div class="cms-container"><div class="cms-grid two"><div class="cms-card"><h2>Préparer sa visite</h2><p>Horaires, accès et informations pratiques.</p></div><div class="cms-card"><h2>Nous trouver</h2><p>Adresse et coordonnées du musée.</p></div></div></div></section>',
  },
  {
    id: "museum-hours",
    label: "Horaires",
    category: "Musée",
    media: icon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    content: '<section class="cms-section"><div class="cms-container"><div class="cms-museum-placeholder" data-cms-dynamic="museum.hours"><strong>Horaires d’ouverture</strong>Les horaires publiés seront affichés ici.</div></div></section>',
  },
  {
    id: "museum-tickets",
    label: "Billetterie",
    category: "Musée",
    media: icon('<path d="M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4z"/><path d="M13 7v2M13 11v2M13 15v2"/>'),
    content: '<section class="cms-section"><div class="cms-container"><div class="cms-card" style="text-align:center;"><h2>Réserver votre visite</h2><p>Accédez à la billetterie du musée.</p><div class="cms-actions" style="justify-content:center;"><a class="cms-button" href="#">Billetterie</a></div></div></div></section>',
  },
  {
    id: "museum-contact",
    label: "Contact",
    category: "Musée",
    media: icon('<path d="M4 5h16v14H4z"/><path d="m4 7 8 6 8-6"/>'),
    content: '<section class="cms-section"><div class="cms-container"><div class="cms-grid two"><div class="cms-card"><h2>Contact</h2><p>Écrivez-nous pour toute question.</p></div><div class="cms-museum-placeholder" data-cms-dynamic="museum.contact"><strong>Coordonnées</strong>Email, téléphone et adresse du musée.</div></div></div></section>',
  },
  {
    id: "museum-team",
    label: "Équipe",
    category: "Musée",
    media: icon('<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2"/><path d="M3 20c0-4 3-6 6-6s6 2 6 6M14 14c3 0 6 2 6 6"/>'),
    content: '<section class="cms-section"><div class="cms-container"><div class="cms-museum-placeholder" data-cms-dynamic="museum.team"><strong>L’équipe du musée</strong>Les guides et l’équipe seront affichés ici.</div></div></section>',
  },
  {
    id: "museum-events",
    label: "Événements",
    category: "Musée",
    media: icon('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/>'),
    content: '<section class="cms-section"><div class="cms-container"><div class="cms-museum-placeholder" data-cms-dynamic="museum.events" data-limit="6"><strong>Événements</strong>Les activités et événements publiés seront affichés ici.</div></div></section>',
  },
  {
    id: "museum-exhibitions",
    label: "Expositions",
    category: "Musée",
    media: icon('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h7M7 16h4"/>'),
    content: '<section class="cms-section"><div class="cms-container"><div class="cms-museum-placeholder" data-cms-dynamic="museum.exhibitions" data-limit="6"><strong>Expositions</strong>Les expositions publiées seront affichées ici.</div></div></section>',
  },
];
