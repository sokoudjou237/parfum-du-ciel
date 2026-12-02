/**
 * Lecture à l'EXÉCUTION d'une variable d'environnement publique (préfixe « NEXT_PUBLIC »).
 *
 * Le compilateur de Next remplace, dans le code serveur, l'accès direct à ces variables, qu'il soit écrit avec un
 * nom littéral ou avec une constante de clé dans le même fichier : la valeur du serveur de build serait alors figée
 * dans l'image (vide quand l'image est construite par la CI). Ici l'objet d'environnement est reçu en paramètre :
 * le compilateur ne peut rien remplacer et la valeur du serveur est lue à chaque appel.
 * Ne lisez jamais ces variables autrement dans du code serveur ; un test et la CI le vérifient.
 */
export function readRuntimeEnv(
  key: string,
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  return env[key];
}
