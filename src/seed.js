// Contenu initial du site, repris des étiquettes et logos de la brasserie.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const id = () => crypto.randomBytes(6).toString('hex');
const today = () => new Date().toISOString().slice(0, 10);

module.exports = function seed() {
  const password = process.env.ADMIN_PASSWORD || 'Margouillat2026!';

  return {
    settings: {
      name: 'Brasserie Margouillat',
      tagline: { fr: 'Les plaisirs du pain liquide', en: 'The pleasures of liquid bread' },
      metaDescription: {
        fr: 'Brasserie Margouillat : bières artisanales brassées et embouteillées à Aucamville. Découvrez la Bindelle, notre bière blonde légère, fraîche et authentique.',
        en: 'Brasserie Margouillat: craft beers brewed and bottled in Aucamville. Discover Bindelle, our light, fresh and authentic blonde beer.',
      },
      phone: '+33 7 53 71 69 90',
      email: '',
      address: '49 route de Paris',
      city: '31140 Aucamville',
      hours: { fr: '', en: '' },
      socials: { instagram: '', facebook: '', tiktok: '' },
      announcement: {
        enabled: true,
        text: {
          fr: 'Bientôt disponible : la Bindelle, notre bière blonde 5,1 % !',
          en: 'Coming soon: Bindelle, our 5.1% blonde beer!',
        },
        link: '/bieres/bindelle',
      },
      // Informations des mentions légales (Réglages → Mentions légales)
      legal: {
        company: 'Brasserie Margouillat',
        legalForm: '',
        capital: '',
        rcs: '',
        siret: '',
        vat: '',
        publisher: '',
        licence: '',
        hostName: '',
        hostAddress: '',
        hostPhone: '',
      },
      ageGate: true,
      sections: { beers: true, brewery: true, director: true, engagements: true, news: true },
      updatedAt: new Date().toISOString(),
    },

    home: {
      kicker: { fr: 'Bières artisanales · Depuis 2026', en: 'Craft beers · Since 2026' },
      title: { fr: 'Les plaisirs du pain liquide', en: 'The pleasures of liquid bread' },
      text: {
        fr: 'Brassée et embouteillée à Aucamville, la Bindelle est une bière blonde légère, fraîche et authentique, inspirée par le petit lézard qui se prélasse au soleil.',
        en: 'Brewed and bottled in Aucamville, Bindelle is a light, fresh and authentic blonde beer, inspired by the little lizard basking in the sun.',
      },
      ctaLabel: { fr: 'Découvrir nos bières', en: 'Discover our beers' },
      image: '/img/logo-margouillat.webp',
    },

    pages: {
      brewery: {
        title: { fr: 'La Brasserie', en: 'The Brewery' },
        subtitle: { fr: 'Le petit lézard qui se prélasse au soleil…', en: 'The little lizard basking in the sun…' },
        body: {
          fr: "Le margouillat, c'est ce petit lézard que l'on croise sur les murs chauffés par le soleil. Il a donné son nom à notre brasserie, née en 2026 à Aucamville.\n\nNos bières sont brassées et embouteillées sur place, avec des ingrédients simples : de l'eau, des malts d'orge, des houblons et de la levure. Rien de plus, pour une bière légère, fraîche et authentique.",
          en: 'The margouillat is the little lizard you spot on sun-warmed walls. It gave its name to our brewery, founded in 2026 in Aucamville.\n\nOur beers are brewed and bottled on site with simple ingredients: water, barley malts, hops and yeast. Nothing more, for a light, fresh and authentic beer.',
        },
        image: '',
      },
      director: {
        title: { fr: 'Le mot du directeur', en: 'A word from the director' },
        subtitle: { fr: 'Une bière qui nous ressemble', en: 'A beer that reflects who we are' },
        body: {
          fr: [
            'Bienvenue à la Brasserie Margouillat.',
            "Notre aventure est partie d'une idée simple : brasser à Aucamville une bière légère, fraîche et authentique, faite avec de l'eau, des malts d'orge, des houblons et de la levure. Rien de plus. La Bindelle est le fruit de cette exigence.",
            "Le margouillat, ce petit lézard qui a dû quitter la forêt tropicale pour nos murs et nos jardins, nous rappelle chaque jour ce que nous devons à la nature. C'est pourquoi nous reversons 3 % de notre chiffre d'affaires au programme Green-Forever.",
            'Merci de votre confiance, et à très bientôt à la brasserie. Avec modération, bien sûr.',
          ].join('\n\n'),
          en: [
            'Welcome to Brasserie Margouillat.',
            'Our adventure started with a simple idea: brewing a light, fresh and authentic beer in Aucamville, made with water, barley malts, hops and yeast. Nothing more. Bindelle is the result of that commitment.',
            'The margouillat, the little lizard that had to leave the rainforest for our walls and gardens, reminds us every day of what we owe to nature. That is why we give 3% of our turnover to the Green-Forever program.',
            'Thank you for your trust, and see you soon at the brewery. Responsibly, of course.',
          ].join('\n\n'),
        },
        signName: 'Prénom Nom',
        signRole: { fr: 'Directeur de la Brasserie Margouillat', en: 'Director, Brasserie Margouillat' },
        image: '',
      },
      engagements: {
        title: { fr: 'Nos Engagements', en: 'Our Commitments' },
        subtitle: { fr: '« Protégeons nos forêts »', en: '“Let’s protect our forests”' },
        body: {
          fr: "Le Margouillat est une espèce reptilienne qui autrefois avait pour habitat naturel la forêt tropicale humide. Il s'est adapté au fil des années aux habitations humaines et aux jardins à cause de la disparition progressive des forêts et du changement climatique.\n\nDe ce fait, la Brasserie Margouillat consacre 3 % de son chiffre d'affaires au programme Green-Forever afin de soutenir l'éco-responsabilité en milieu forestier, la biodiversité et le développement durable.",
          en: 'The Margouillat is a reptile whose natural habitat used to be the tropical rainforest. Over the years it has adapted to human homes and gardens because of the gradual loss of forests and climate change.\n\nThat is why Brasserie Margouillat gives 3% of its turnover to the Green-Forever program, supporting eco-responsibility in forest areas, biodiversity and sustainable development.',
        },
        highlight: '3 %',
        highlightText: {
          fr: "de notre chiffre d'affaires reversés au programme Green-Forever",
          en: 'of our turnover donated to the Green-Forever program',
        },
        image: '',
      },
      legal: {
        title: { fr: 'Mentions légales', en: 'Legal notice' },
        subtitle: { fr: '', en: '' },
        // Les mentions obligatoires sont générées à partir des Réglages ; ce texte s'ajoute à la fin
        body: { fr: '', en: '' },
        image: '',
      },
    },

    beers: [
      {
        id: id(),
        slug: 'bindelle',
        name: 'Bindelle',
        style: { fr: 'Bière blonde', en: 'Blonde beer' },
        tagline: { fr: 'Légère, fraîche & authentique', en: 'Light, fresh & authentic' },
        description: {
          fr: 'Notre première bière : une blonde désaltérante aux notes de céréales et de houblon, à savourer bien fraîche au soleil, comme un margouillat.',
          en: 'Our first beer: a thirst-quenching blonde with cereal and hop notes, best enjoyed chilled in the sun, like a margouillat.',
        },
        abv: '5,1',
        volume: '33 cl',
        ibu: '',
        ebc: '',
        temperature: '6–8 °C',
        ingredients: { fr: "Eau, malts d'orge, houblons, levure.", en: 'Water, barley malts, hops, yeast.' },
        allergens: { fr: 'Contient du gluten.', en: 'Contains gluten.' },
        price: '',
        status: 'soon',
        image: '/img/etiquette-bindelle.jpg',
        visible: true,
        featured: true,
        order: 1,
      },
    ],

    news: [
      {
        id: id(),
        title: { fr: 'La Bindelle arrive bientôt !', en: 'Bindelle is coming soon!' },
        excerpt: {
          fr: 'Notre bière blonde 5,1 % sera très prochainement disponible.',
          en: 'Our 5.1% blonde beer will be available very soon.',
        },
        body: {
          fr: "Après de longs mois de mise au point, la Bindelle, notre bière blonde légère et fraîche, sera bientôt disponible.\n\nSuivez nos actualités pour connaître la date de lancement et les points de vente.",
          en: 'After months of fine-tuning, Bindelle, our light and fresh blonde beer, will soon be available.\n\nFollow our news to find out the launch date and where to buy it.',
        },
        image: '',
        date: today(),
        published: true,
      },
    ],

    // Onglets supplémentaires créés depuis l'administration
    tabs: [],

    messages: [],

    admins: [
      {
        id: id(),
        username: process.env.ADMIN_USER || 'admin',
        passwordHash: bcrypt.hashSync(password, 10),
        mustChangePassword: !process.env.ADMIN_PASSWORD,
      },
    ],
  };
};
