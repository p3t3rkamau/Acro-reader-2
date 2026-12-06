import { notFound } from 'next/navigation';
import DocumentLibrary from '@/components/library/DocumentLibrary';
import { getDocumentLibrary } from '@/lib/server/getDocumentLibrary';
import { getLibraryOrganizationContext } from '@/lib/server/getLibraryOrganizationContext';
import { getViewerSession } from '@/lib/auth/requireViewer';

type Props = {
  params: Promise<{ segments: string[] }>;
  searchParams: Promise<{ organizationId?: string }>;
};

export default async function LibraryPage({ params, searchParams }: Props) {
  const [{ segments }, { organizationId }, session] = await Promise.all([params, searchParams, getViewerSession()]);
  const context = await getLibraryOrganizationContext(organizationId);
  if (organizationId && !context.selected) notFound();

  const selectedId = context.selected?.id;
  const library = await getDocumentLibrary({
    organizationId: selectedId,
    userId: session?.user?.id,
    isGlobalAdmin: session?.user?.role === 'ADMIN',
  });

  return (
    <DocumentLibrary
      path={segments}
      library={library}
      organizationId={selectedId}
      organizationName={context.selected?.name}
      organizations={context.organizations}
    />
  );
}
