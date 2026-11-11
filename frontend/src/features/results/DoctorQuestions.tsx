/**
 * Questions to take to the doctor, laid out like a short note the user can show.
 * @param props.questions - Questions generated from the flagged values
 * @returns The section, or nothing when there are no questions
 */
export function DoctorQuestions({ questions }: { questions: string[] }) {
  if (questions.length === 0) return null;

  return (
    <section aria-labelledby="doctor-questions" className="rounded-2xl bg-surface px-6 py-7 shadow-[0_1px_2px_rgb(0_0_0/0.04)] ring-1 ring-line sm:px-8">
      <h2 id="doctor-questions" className="text-3xl">Questions to ask your doctor</h2>
      <p className="mt-2 text-sm text-ink-muted">You can show this list at your next appointment.</p>
      <ol className="mt-6 space-y-3">
        {questions.map((question, index) => (
          <li key={question} className="flex gap-4">
            <span aria-hidden="true" className="w-5 shrink-0 font-serif text-lg text-ink-muted">{index + 1}</span>
            <span>{question}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
