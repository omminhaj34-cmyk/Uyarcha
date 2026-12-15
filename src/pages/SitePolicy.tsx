import { Link, useLocation } from "react-router-dom";
import Layout from "@/components/Layout";
import { directoryPath } from "@/lib/seo";

const policies = {
  "/editorial-policy/": {
    title: "Editorial and job verification policy",
    sections: [
      ["Where listings come from", "Uyarcha uses employer career sites and public recruitment feeds. A job page may include the employer’s official link and the date the application link was last checked."],
      ["How automated listings are reviewed", "Laya suggests a job category and highlights unclear eligibility or suspicious terms. An editor checks the employer source, reviews the draft, and approves it before it can be published. Check the employer’s current posting for official requirements and application instructions."],
      ["Corrections and expired roles", "Use the contact page to report an incorrect listing, a broken link, an expired vacancy, or an unauthorized post. Include the Uyarcha listing and the employer link so an editor can investigate."],
    ],
  },
  "/terms/": {
    title: "Terms and conditions",
    sections: [
      ["Using Uyarcha", "Uyarcha provides technology articles, study resources, and career information. Use the site for lawful purposes and respect any terms or licenses that apply to third-party resources."],
      ["External applications", "Employer websites handle applications and hiring decisions. Check the employer’s application instructions and privacy terms before supplying information. Avoid submitting resumes or personal records through Uyarcha’s contact form."],
    ],
  },
  "/disclaimer/": {
    title: "Disclaimer",
    sections: [
      ["Career information", "Vacancies, deadlines, and requirements can change after a link check. Verify current details through the employer’s official listing. Publication on Uyarcha does not guarantee an interview or job offer."],
      ["Third-party material", "Names and links identify the relevant organization or resource. Refer to the original publisher for the most current information and applicable usage terms."],
    ],
  },
};

export default function SitePolicy() {
  const path = directoryPath(useLocation().pathname.toLowerCase()) as keyof typeof policies;
  const { title, sections } = policies[path];
  return (
    <Layout>
      <div className="container max-w-3xl space-y-7 py-12 sm:py-16">
        <h1 className="font-display text-3xl font-extrabold sm:text-4xl">{title}</h1>
        {sections.map(([heading, body]) => (
          <section key={heading} className="space-y-2">
            <h2 className="font-display text-xl font-bold">{heading}</h2>
            <p className="leading-relaxed text-muted-foreground">{body}</p>
          </section>
        ))}
        <p className="flex flex-wrap gap-4 text-sm font-semibold text-accent">
          <Link to="/contact/" className="underline">Contact Uyarcha</Link>
          <Link to="/privacy-policy/" className="underline">Privacy policy</Link>
        </p>
      </div>
    </Layout>
  );
}
