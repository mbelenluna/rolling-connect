import AssessmentClient from './AssessmentClient';

export const dynamic = 'force-dynamic';

export default async function AssessmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AssessmentClient attemptId={id} />;
}
