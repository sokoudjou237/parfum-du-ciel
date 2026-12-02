import Link from 'next/link';

interface AdminSectionPlaceholderProps {
  title: string;
  description: string;
  storyReference: string;
  activeFilter?: string | null;
}

export function AdminSectionPlaceholder({
  title,
  description,
  storyReference,
  activeFilter,
}: AdminSectionPlaceholderProps) {
  return (
    <section className="space-y-6">
      <header className="space-y-1 border-b border-[#E4E2DD] pb-4">
        <h1 className="font-serif text-3xl font-semibold text-[#18181B]">{title}</h1>
        <p className="text-sm text-[#52525B]">{description}</p>
      </header>

      {activeFilter ? (
        <div
          data-admin="active-filter"
          className="inline-flex items-center gap-2 rounded-[8px] border border-[#EBD5DA] bg-[#FBF0F2] px-3 py-1.5 text-sm font-semibold text-[#6B3541]"
        >
          <span>Filtre actif : {activeFilter}</span>
        </div>
      ) : null}

      <div className="rounded-[12px] border border-[#E4E2DD] bg-[#FAF9F7] p-6 space-y-3">
        <p className="text-base text-[#18181B]">
          Cette section d’administration est réservée pour la suite du déploiement ({storyReference}).
        </p>
        <p className="text-sm text-[#52525B]">
          Votre session administratrice est active et cette route est protégée côté serveur.
        </p>
        <div>
          <Link
            href="/admin"
            className="focus-ring-light inline-flex min-h-[44px] items-center rounded-[8px] border border-[#71717A] bg-[#FFFFFF] px-4 py-2 text-sm font-semibold text-[#18181B] hover:bg-[#FAF9F7]"
          >
            Retour au tableau de bord
          </Link>
        </div>
      </div>
    </section>
  );
}
