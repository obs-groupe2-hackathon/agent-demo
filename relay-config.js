/* Adresse du relais IA de l'équipe (Cloudflare Worker, dossier worker/). Ce n'est PAS une clé : la clé Groq reste
   dans un secret Cloudflare. Vide = pas de relais, chaque utilisateur colle sa propre clé comme avant. */
export const RELAY_URL = "https://novalia-ia.olivier-dupont-5e3.workers.dev";
