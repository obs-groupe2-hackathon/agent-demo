// Configuration Firebase du projet agent-demo-iae : publique par conception (ce ne sont pas des secrets).
// La protection de la base vient des règles Firestore (firestore.rules), pas de ces valeurs.
// Aucune clé de LLM ne doit jamais figurer ici.
export const firebaseConfig = {
  apiKey: "AIzaSyBLnvsRr3nHBO59x-UxwVKJ_yse14njb1M",
  authDomain: "agent-demo-iae.firebaseapp.com",
  projectId: "agent-demo-iae",
  storageBucket: "agent-demo-iae.firebasestorage.app",
  messagingSenderId: "276498980818",
  appId: "1:276498980818:web:7fb5c18a42861d7cb3320b"
};
