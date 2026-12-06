import { notFound } from 'next/navigation';
import DocumentLibrary from '@/components/library/DocumentLibrary';
import { getDocumentLibrary } from '@/lib/server/getDocumentLibrary';
import { getLibraryOrganizationContext } from '@/lib/server/getLibraryOrganizationContext';
import { getViewerSession } from '@/lib/auth/requireViewer';

type Props = { searchParams: Promise<{ organizationId?: string }> };

export default async function HomePage({ searchParams }: Props) {
  const [{ organizationId }, context, session] = await Promise.all([
    searchParams,
    getLibraryOrganizationContext((await searchParams).organizationId),
    getViewerSession(),
  ]);

  if (organizationId && !context.selected) notFound();

  const selectedId = context.selected?.id;
  const library = await getDocumentLibrary({
    organizationId: selectedId,
    userId: session?.user?.id,
    isGlobalAdmin: session?.user?.role === 'ADMIN',
  });

  return (
    <DocumentLibrary
      library={library}
      organizationId={selectedId}
      organizationName={context.selected?.name}
      organizations={context.organizations}
    />
  );
}
