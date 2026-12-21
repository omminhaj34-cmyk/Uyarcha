import Layout from "@/components/Layout";
import { Link } from "react-router-dom";

const guides = [
  {
    title: "Write a resume for an internship",
    paragraphs: [
      "Pick a role and underline two responsibilities in the employer’s description. Put the project or coursework that best demonstrates those responsibilities near the top of your resume. Name the problem, what you contributed, and the outcome you can explain.",
      "For a software project, a link to a short README with setup steps and one example is often more useful than a long skills list. If you worked in a team, state your contribution explicitly. Keep a private master resume and tailor the version you send for each role.",
    ],
  },
  {
    title: "Practice explaining an engineering decision",
    paragraphs: [
      "Choose one project with a decision you can defend, such as how you handled a slow query or tested a form. In two minutes, explain who needed the change, the options you considered, what you chose, and how you checked the result.",
      "Ask a practice partner to change one constraint, such as the budget or expected traffic. Explain what you would revisit. For placement interviews, keep one example each of debugging, collaboration, and learning a tool under a deadline.",
    ],
  },
  {
    title: "Build an AI or machine learning portfolio example",
    paragraphs: [
      "Choose a small public dataset with a clear target. Start with a simple baseline, reserve a test set, and describe one way information could leak into training. Use a metric that reflects the kind of mistake you care about.",
      "In the project README, report a failure case and what you would investigate next. A reviewer should be able to reproduce your baseline and see how you judged the result before reading about a larger model.",
    ],
  },
];

export default function CareerResources() {
  return (
    <Layout>
      <div className="container max-w-4xl space-y-8 py-12 sm:py-16">
        <header className="space-y-3">
          <h1 className="font-display text-3xl font-extrabold sm:text-4xl">Career resources</h1>
          <p className="text-muted-foreground">Practical exercises for internships, placements, and early-career technology roles.</p>
        </header>
        {guides.map(({ title, paragraphs }) => (
          <article className="space-y-3 rounded-xl border border-border bg-card p-5 sm:p-7" key={title}>
            <h2 className="font-display text-xl font-bold">{title}</h2>
            {paragraphs.map((paragraph) => <p key={paragraph} className="leading-relaxed text-muted-foreground">{paragraph}</p>)}
          </article>
        ))}
        <div className="flex flex-wrap gap-4 text-sm font-semibold text-accent">
          <Link className="underline" to="/jobs/">Browse jobs</Link>
          <Link className="underline" to="/blog/?tag=career">Read more career articles</Link>
          <Link className="underline" to="/editorial-policy/">Editorial and verification policy</Link>
        </div>
      </div>
    </Layout>
  );
}
