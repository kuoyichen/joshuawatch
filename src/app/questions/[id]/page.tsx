import { QuestionDetail } from "@/components/QuestionDetail";

export default async function QuestionPage({ params }: PageProps<"/questions/[id]">) {
  return <QuestionDetail id={(await params).id} />;
}
