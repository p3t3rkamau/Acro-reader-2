import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import PDFApp from '@/components/pdf-viewer/PDFApp';
import { getViewerSession } from '@/lib/auth/requireViewer';
import { getTrialLinkAccess } from '@/lib/permissions/trial-link-access';

export const metadata: Metadata = { referrer: 'no-referrer' };

type Props = {
  searchParams: Promise<{ url?: string }>;
};

export default async function ReaderPage({ searchParams }: Props) {
  const { url } = await searchParams;

  // Device-local PDFs remain available without an account. Catalogue documents
  // are served only through our authenticated same-origin endpoint.
  if (url?.includes('/api/organization-editions/')) {
    const session = await getViewerSession();
    if (!session) {
      const readerPath = `/reader?${new URLSearchParams({ url }).toString()}`;
      redirect(`/login?returnTo=${encodeURIComponent(readerPath)}`);
    }
  }

  if (url?.includes('/api/documents/')) {
    const session = await getViewerSession();
    let validTrial = false;

    // Passwordless trial links must use a relative same-origin file URL. This
    // prevents a valid token being forwarded to an arbitrary external host.
    if (!session && url.startsWith('/api/documents/')) {
      const requested = new URL(url, 'https://acroreader.invalid');
      const segments = requested.pathname.split('/');
      const documentId = segments.length === 5 && segments[1] === 'api' && segments[2] === 'documents' && segments[4] === 'file'
        ? segments[3]
        : null;
      const trialToken = requested.searchParams.get('trial');
      const revisionId = requested.searchParams.get('revision');
      if (documentId && trialToken && revisionId) {
        validTrial = Boolean(await getTrialLinkAccess(trialToken, documentId, revisionId));
      }
    }

    if (!session && !validTrial) {
      // Preserve the selected manual through sign-in. ViewerLoginForm accepts
      // only an internal returnTo path, so this cannot become an open redirect.
      const readerPath = `/reader?${new URLSearchParams({ url }).toString()}`;
      redirect(`/login?returnTo=${encodeURIComponent(readerPath)}`);
    }
  }

  return <PDFApp />;
}
