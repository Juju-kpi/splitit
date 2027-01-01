// GENERE PAR store/build-privacy.mjs — NE PAS EDITER A LA MAIN.
// La source est privacy-policy*.md a la racine du depot.
// Relancer :  node store/build-privacy.mjs

export type PolicyBlock =
  | { type: 'p'; text: string }
  | { type: 'ul'; items: string[] }

export interface Policy {
  label: string
  title: string
  updated: string
  sections: { heading: string; blocks: PolicyBlock[] }[]
}

export const PRIVACY_LANGS = ["fr","en","es","de","it"] as const
export type PolicyLang = (typeof PRIVACY_LANGS)[number]

export const PRIVACY: Record<PolicyLang, Policy> = {
  "fr": {
    "label": "Français",
    "title": "Politique de confidentialité — Scan2Split",
    "updated": "Dernière mise à jour : 1er janvier 2027",
    "sections": [
      {
        "heading": "1. Données collectées",
        "blocks": [
          {
            "type": "p",
            "text": "Scan2Split collecte uniquement les données nécessaires au fonctionnement de l'application :"
          },
          {
            "type": "ul",
            "items": [
              "**Adresse email et nom d'utilisateur** — pour créer et identifier votre compte",
              "**Dépenses et groupes** — les montants, descriptions et répartitions que vous saisissez",
              "**Photos de tickets** — uniquement si vous choisissez d'en uploader une",
              "**Notifications** — si vous les activez, l'identifiant qui permet de les envoyer à votre appareil ou navigateur",
              "**Corrections de tickets** — le texte lu et votre correction, quand vous modifiez un article scanné"
            ]
          }
        ]
      },
      {
        "heading": "2. Utilisation des données",
        "blocks": [
          {
            "type": "p",
            "text": "Vos données sont utilisées exclusivement pour :"
          },
          {
            "type": "ul",
            "items": [
              "Vous permettre de vous connecter à votre compte",
              "Afficher et partager vos dépenses avec les membres de vos groupes",
              "Améliorer la reconnaissance des tickets pour tous les utilisateurs, à partir de vos corrections. Elles sont associées à une empreinte de votre compte, sans votre nom ni votre adresse email"
            ]
          }
        ]
      },
      {
        "heading": "3. Lecture des tickets",
        "blocks": [
          {
            "type": "p",
            "text": "Quand vous scannez un ticket, sa photo est envoyée à **Mistral AI**, notre prestataire de reconnaissance, qui en extrait les articles et les prix. La photo est envoyée sans votre nom ni votre adresse email, mais elle contient tout ce qui est imprimé sur le ticket. Si ce service est indisponible, la lecture se fait sur nos propres serveurs."
          },
          {
            "type": "p",
            "text": "Le scan est facultatif : vous pouvez saisir vos dépenses à la main. Évitez de photographier un ticket contenant des informations sensibles."
          }
        ]
      },
      {
        "heading": "4. Partage des données",
        "blocks": [
          {
            "type": "p",
            "text": "Nous ne vendons, ne louons et ne partageons jamais vos données personnelles avec des tiers à des fins commerciales."
          },
          {
            "type": "p",
            "text": "Pour fonctionner, l'application s'appuie sur des prestataires qui traitent les données pour notre compte :"
          },
          {
            "type": "ul",
            "items": [
              "**Supabase (AWS EU)** — base de données et photos de tickets",
              "**Render et Vercel** — hébergement du serveur et du site",
              "**Mistral AI** — lecture des tickets",
              "**Expo, Google et le service de votre navigateur** — envoi des notifications",
              "**Notre prestataire d'emails** — réinitialisation du mot de passe et export de vos données"
            ]
          }
        ]
      },
      {
        "heading": "5. Conservation des données",
        "blocks": [
          {
            "type": "p",
            "text": "Vos données sont conservées tant que votre compte est actif. Vous pouvez demander la suppression de votre compte à tout moment depuis l'application (Réglages → Supprimer mon compte)."
          },
          {
            "type": "p",
            "text": "Les photos de tickets ne sont accessibles que par des liens temporaires. Une photo est effacée quand la dépense est supprimée. Lorsque vous supprimez votre compte, vos photos et vos corrections de tickets sont effacées ; vos dépenses passées restent visibles pour les autres membres de vos groupes, sous votre nom d'affichage. Les corrections enregistrées avant janvier 2027 ne sont rattachées à aucun compte et sont conservées."
          }
        ]
      },
      {
        "heading": "6. Sécurité",
        "blocks": [
          {
            "type": "p",
            "text": "Les mots de passe sont chiffrés (bcrypt). Les communications sont chiffrées via HTTPS."
          }
        ]
      },
      {
        "heading": "7. Contact",
        "blocks": [
          {
            "type": "p",
            "text": "Pour toute question : **ares88775@gmail.com**"
          }
        ]
      }
    ]
  },
  "en": {
    "label": "English",
    "title": "Privacy Policy — Scan2Split",
    "updated": "Last updated: 1 January 2027",
    "sections": [
      {
        "heading": "1. Data we collect",
        "blocks": [
          {
            "type": "p",
            "text": "Scan2Split only collects the data the app needs to work:"
          },
          {
            "type": "ul",
            "items": [
              "**Email address and username** — to create and identify your account",
              "**Expenses and groups** — the amounts, descriptions and splits you enter",
              "**Receipt photos** — only if you choose to upload one",
              "**Notifications** — if you turn them on, the identifier used to send them to your device or browser",
              "**Receipt corrections** — the text that was read and your correction, when you edit a scanned item"
            ]
          }
        ]
      },
      {
        "heading": "2. How we use your data",
        "blocks": [
          {
            "type": "p",
            "text": "Your data is used solely to:"
          },
          {
            "type": "ul",
            "items": [
              "Let you sign in to your account",
              "Display and share your expenses with the members of your groups",
              "Improve receipt recognition for all users, based on your corrections. They are linked to a fingerprint of your account, without your name or email address"
            ]
          }
        ]
      },
      {
        "heading": "3. Reading your receipts",
        "blocks": [
          {
            "type": "p",
            "text": "When you scan a receipt, its photo is sent to **Mistral AI**, our recognition provider, which extracts the items and prices. The photo is sent without your name or email address, but it contains everything printed on the receipt. If that service is unavailable, the receipt is read on our own servers."
          },
          {
            "type": "p",
            "text": "Scanning is optional: you can enter your expenses by hand. Avoid photographing receipts that contain sensitive information."
          }
        ]
      },
      {
        "heading": "4. Sharing your data",
        "blocks": [
          {
            "type": "p",
            "text": "We never sell, rent or share your personal data with third parties for commercial purposes."
          },
          {
            "type": "p",
            "text": "To run the app, we rely on providers that process data on our behalf:"
          },
          {
            "type": "ul",
            "items": [
              "**Supabase (AWS EU)** — database and receipt photos",
              "**Render and Vercel** — hosting of the server and the website",
              "**Mistral AI** — receipt reading",
              "**Expo, Google and your browser's service** — delivery of notifications",
              "**Our email provider** — password resets and the export of your data"
            ]
          }
        ]
      },
      {
        "heading": "5. Data retention",
        "blocks": [
          {
            "type": "p",
            "text": "Your data is kept for as long as your account is active. You can request deletion of your account at any time from within the app (Settings → Delete my account)."
          },
          {
            "type": "p",
            "text": "Receipt photos can only be opened through temporary links. A photo is erased when its expense is deleted. When you delete your account, your receipt photos and corrections are erased; your past expenses remain visible to the other members of your groups, under your display name. Corrections saved before January 2027 are not linked to any account and are kept."
          }
        ]
      },
      {
        "heading": "6. Security",
        "blocks": [
          {
            "type": "p",
            "text": "Passwords are hashed (bcrypt). Communications are encrypted over HTTPS."
          }
        ]
      },
      {
        "heading": "7. Contact",
        "blocks": [
          {
            "type": "p",
            "text": "Any questions: **ares88775@gmail.com**"
          }
        ]
      }
    ]
  },
  "es": {
    "label": "Español",
    "title": "Política de privacidad — Scan2Split",
    "updated": "Última actualización: 1 de enero de 2027",
    "sections": [
      {
        "heading": "1. Datos recogidos",
        "blocks": [
          {
            "type": "p",
            "text": "Scan2Split solo recoge los datos necesarios para el funcionamiento de la aplicación:"
          },
          {
            "type": "ul",
            "items": [
              "**Dirección de correo y nombre de usuario** — para crear e identificar tu cuenta",
              "**Gastos y grupos** — los importes, descripciones y repartos que introduces",
              "**Fotos de tickets** — únicamente si decides subir alguna",
              "**Notificaciones** — si las activas, el identificador que permite enviarlas a tu dispositivo o navegador",
              "**Correcciones de tickets** — el texto leído y tu corrección, cuando modificas un artículo escaneado"
            ]
          }
        ]
      },
      {
        "heading": "2. Uso de los datos",
        "blocks": [
          {
            "type": "p",
            "text": "Tus datos se utilizan exclusivamente para:"
          },
          {
            "type": "ul",
            "items": [
              "Permitirte iniciar sesión en tu cuenta",
              "Mostrar y compartir tus gastos con los miembros de tus grupos",
              "Mejorar el reconocimiento de tickets para todos los usuarios a partir de tus correcciones. Se asocian a una huella de tu cuenta, sin tu nombre ni tu correo"
            ]
          }
        ]
      },
      {
        "heading": "3. Lectura de los tickets",
        "blocks": [
          {
            "type": "p",
            "text": "Cuando escaneas un ticket, su foto se envía a **Mistral AI**, nuestro proveedor de reconocimiento, que extrae los artículos y los precios. La foto se envía sin tu nombre ni tu correo, pero contiene todo lo que está impreso en el ticket. Si ese servicio no está disponible, la lectura se hace en nuestros propios servidores."
          },
          {
            "type": "p",
            "text": "El escaneo es opcional: puedes introducir tus gastos a mano. Evita fotografiar tickets con información sensible."
          }
        ]
      },
      {
        "heading": "4. Comunicación de los datos",
        "blocks": [
          {
            "type": "p",
            "text": "Nunca vendemos, alquilamos ni compartimos tus datos personales con terceros con fines comerciales."
          },
          {
            "type": "p",
            "text": "Para funcionar, la aplicación se apoya en proveedores que tratan los datos por cuenta nuestra:"
          },
          {
            "type": "ul",
            "items": [
              "**Supabase (AWS UE)** — base de datos y fotos de tickets",
              "**Render y Vercel** — alojamiento del servidor y del sitio web",
              "**Mistral AI** — lectura de los tickets",
              "**Expo, Google y el servicio de tu navegador** — envío de las notificaciones",
              "**Nuestro proveedor de correo** — restablecimiento de la contraseña y exportación de tus datos"
            ]
          }
        ]
      },
      {
        "heading": "5. Conservación de los datos",
        "blocks": [
          {
            "type": "p",
            "text": "Tus datos se conservan mientras tu cuenta esté activa. Puedes solicitar la eliminación de tu cuenta en cualquier momento desde la aplicación (Ajustes → Eliminar mi cuenta)."
          },
          {
            "type": "p",
            "text": "Las fotos de tickets solo son accesibles mediante enlaces temporales. Una foto se borra cuando se elimina el gasto. Al eliminar tu cuenta, se borran tus fotos y tus correcciones de tickets; tus gastos anteriores siguen visibles para los demás miembros de tus grupos, con tu nombre visible. Las correcciones guardadas antes de enero de 2027 no están vinculadas a ninguna cuenta y se conservan."
          }
        ]
      },
      {
        "heading": "6. Seguridad",
        "blocks": [
          {
            "type": "p",
            "text": "Las contraseñas se cifran (bcrypt). Las comunicaciones se cifran mediante HTTPS."
          }
        ]
      },
      {
        "heading": "7. Contacto",
        "blocks": [
          {
            "type": "p",
            "text": "Para cualquier pregunta: **ares88775@gmail.com**"
          }
        ]
      }
    ]
  },
  "de": {
    "label": "Deutsch",
    "title": "Datenschutzerklärung — Scan2Split",
    "updated": "Zuletzt aktualisiert: 1. Januar 2027",
    "sections": [
      {
        "heading": "1. Erhobene Daten",
        "blocks": [
          {
            "type": "p",
            "text": "Scan2Split erhebt ausschließlich die Daten, die für den Betrieb der App erforderlich sind:"
          },
          {
            "type": "ul",
            "items": [
              "**E-Mail-Adresse und Benutzername** — um dein Konto anzulegen und zu identifizieren",
              "**Ausgaben und Gruppen** — die Beträge, Beschreibungen und Aufteilungen, die du eingibst",
              "**Belegfotos** — nur wenn du dich entscheidest, eines hochzuladen",
              "**Benachrichtigungen** — wenn du sie aktivierst, die Kennung, mit der sie an dein Gerät oder deinen Browser gesendet werden",
              "**Belegkorrekturen** — der gelesene Text und deine Korrektur, wenn du einen gescannten Posten änderst"
            ]
          }
        ]
      },
      {
        "heading": "2. Verwendung der Daten",
        "blocks": [
          {
            "type": "p",
            "text": "Deine Daten werden ausschließlich verwendet, um:"
          },
          {
            "type": "ul",
            "items": [
              "dir die Anmeldung an deinem Konto zu ermöglichen",
              "deine Ausgaben den Mitgliedern deiner Gruppen anzuzeigen und mit ihnen zu teilen",
              "die Belegerkennung anhand deiner Korrekturen für alle Nutzer zu verbessern. Sie sind mit einem Fingerabdruck deines Kontos verknüpft, ohne deinen Namen oder deine E-Mail-Adresse"
            ]
          }
        ]
      },
      {
        "heading": "3. Lesen der Belege",
        "blocks": [
          {
            "type": "p",
            "text": "Wenn du einen Beleg scannst, wird das Foto an **Mistral AI**, unseren Dienstleister für die Erkennung, gesendet, der Posten und Preise ausliest. Das Foto wird ohne deinen Namen und deine E-Mail-Adresse übermittelt, enthält aber alles, was auf dem Beleg gedruckt ist. Ist dieser Dienst nicht verfügbar, wird der Beleg auf unseren eigenen Servern gelesen."
          },
          {
            "type": "p",
            "text": "Das Scannen ist freiwillig: Du kannst deine Ausgaben auch von Hand eingeben. Fotografiere möglichst keine Belege mit sensiblen Angaben."
          }
        ]
      },
      {
        "heading": "4. Weitergabe der Daten",
        "blocks": [
          {
            "type": "p",
            "text": "Wir verkaufen, vermieten oder teilen deine personenbezogenen Daten niemals zu kommerziellen Zwecken an Dritte."
          },
          {
            "type": "p",
            "text": "Für den Betrieb der App setzen wir Dienstleister ein, die Daten in unserem Auftrag verarbeiten:"
          },
          {
            "type": "ul",
            "items": [
              "**Supabase (AWS EU)** — Datenbank und Belegfotos",
              "**Render und Vercel** — Hosting des Servers und der Website",
              "**Mistral AI** — Lesen der Belege",
              "**Expo, Google und der Dienst deines Browsers** — Versand der Benachrichtigungen",
              "**Unser E-Mail-Dienstleister** — Zurücksetzen des Passworts und Export deiner Daten"
            ]
          }
        ]
      },
      {
        "heading": "5. Speicherdauer",
        "blocks": [
          {
            "type": "p",
            "text": "Deine Daten werden gespeichert, solange dein Konto aktiv ist. Du kannst die Löschung deines Kontos jederzeit in der App beantragen (Einstellungen → Konto löschen)."
          },
          {
            "type": "p",
            "text": "Belegfotos sind nur über zeitlich begrenzte Links zugänglich. Ein Foto wird gelöscht, wenn die zugehörige Ausgabe gelöscht wird. Wenn du dein Konto löschst, werden deine Belegfotos und Korrekturen gelöscht; deine bisherigen Ausgaben bleiben für die anderen Mitglieder deiner Gruppen unter deinem Anzeigenamen sichtbar. Vor Januar 2027 gespeicherte Korrekturen sind keinem Konto zugeordnet und bleiben erhalten."
          }
        ]
      },
      {
        "heading": "6. Sicherheit",
        "blocks": [
          {
            "type": "p",
            "text": "Passwörter werden gehasht (bcrypt). Die Kommunikation ist über HTTPS verschlüsselt."
          }
        ]
      },
      {
        "heading": "7. Kontakt",
        "blocks": [
          {
            "type": "p",
            "text": "Bei Fragen: **ares88775@gmail.com**"
          }
        ]
      }
    ]
  },
  "it": {
    "label": "Italiano",
    "title": "Informativa sulla privacy — Scan2Split",
    "updated": "Ultimo aggiornamento: 1 gennaio 2027",
    "sections": [
      {
        "heading": "1. Dati raccolti",
        "blocks": [
          {
            "type": "p",
            "text": "Scan2Split raccoglie soltanto i dati necessari al funzionamento dell'applicazione:"
          },
          {
            "type": "ul",
            "items": [
              "**Indirizzo e-mail e nome utente** — per creare e identificare il tuo account",
              "**Spese e gruppi** — gli importi, le descrizioni e le divisioni che inserisci",
              "**Foto degli scontrini** — solo se scegli di caricarne una",
              "**Notifiche** — se le attivi, l'identificativo che permette di inviarle al tuo dispositivo o browser",
              "**Correzioni degli scontrini** — il testo letto e la tua correzione, quando modifichi una voce scansionata"
            ]
          }
        ]
      },
      {
        "heading": "2. Utilizzo dei dati",
        "blocks": [
          {
            "type": "p",
            "text": "I tuoi dati sono utilizzati esclusivamente per:"
          },
          {
            "type": "ul",
            "items": [
              "Consentirti di accedere al tuo account",
              "Mostrare e condividere le tue spese con i membri dei tuoi gruppi",
              "Migliorare il riconoscimento degli scontrini per tutti gli utenti, a partire dalle tue correzioni. Sono associate a un'impronta del tuo account, senza il tuo nome né il tuo indirizzo e-mail"
            ]
          }
        ]
      },
      {
        "heading": "3. Lettura degli scontrini",
        "blocks": [
          {
            "type": "p",
            "text": "Quando scansioni uno scontrino, la foto viene inviata a **Mistral AI**, il nostro fornitore di riconoscimento, che ne estrae le voci e i prezzi. La foto viene inviata senza il tuo nome né il tuo indirizzo e-mail, ma contiene tutto ciò che è stampato sullo scontrino. Se il servizio non è disponibile, la lettura avviene sui nostri server."
          },
          {
            "type": "p",
            "text": "La scansione è facoltativa: puoi inserire le spese a mano. Evita di fotografare scontrini che contengono informazioni sensibili."
          }
        ]
      },
      {
        "heading": "4. Condivisione dei dati",
        "blocks": [
          {
            "type": "p",
            "text": "Non vendiamo, non affittiamo e non condividiamo mai i tuoi dati personali con terzi per finalità commerciali."
          },
          {
            "type": "p",
            "text": "Per funzionare, l'applicazione si affida a fornitori che trattano i dati per nostro conto:"
          },
          {
            "type": "ul",
            "items": [
              "**Supabase (AWS UE)** — database e foto degli scontrini",
              "**Render e Vercel** — hosting del server e del sito",
              "**Mistral AI** — lettura degli scontrini",
              "**Expo, Google e il servizio del tuo browser** — invio delle notifiche",
              "**Il nostro fornitore di e-mail** — reimpostazione della password ed esportazione dei tuoi dati"
            ]
          }
        ]
      },
      {
        "heading": "5. Conservazione dei dati",
        "blocks": [
          {
            "type": "p",
            "text": "I tuoi dati sono conservati finché il tuo account è attivo. Puoi richiedere la cancellazione del tuo account in qualsiasi momento dall'applicazione (Impostazioni → Elimina il mio account)."
          },
          {
            "type": "p",
            "text": "Le foto degli scontrini sono accessibili solo tramite link temporanei. Una foto viene cancellata quando si elimina la spesa. Quando elimini il tuo account, le tue foto e le tue correzioni degli scontrini vengono cancellate; le spese passate restano visibili agli altri membri dei tuoi gruppi, con il tuo nome visualizzato. Le correzioni salvate prima di gennaio 2027 non sono collegate ad alcun account e vengono conservate."
          }
        ]
      },
      {
        "heading": "6. Sicurezza",
        "blocks": [
          {
            "type": "p",
            "text": "Le password sono cifrate (bcrypt). Le comunicazioni sono cifrate tramite HTTPS."
          }
        ]
      },
      {
        "heading": "7. Contatto",
        "blocks": [
          {
            "type": "p",
            "text": "Per qualsiasi domanda: **ares88775@gmail.com**"
          }
        ]
      }
    ]
  }
}
