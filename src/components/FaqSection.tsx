const FAQS = [
  {
    q: "What is AppForge?",
    a: "AppForge is an AI-powered development platform. You describe the product you want in everyday language and AppForge turns that description into a working application you can preview, refine and export.",
  },
  {
    q: "What can I build with AppForge?",
    a: "Websites, web applications, business tools, dashboards, booking systems, online stores and AI assistants. Game development is in development through TrillionEngine and is not yet available as a paid capability.",
  },
  {
    q: "Do I need coding experience?",
    a: "No. You describe the outcome you want. You never have to write code, though the generated source is yours to read and edit if you want to.",
  },
  {
    q: "Can I build a website for my business?",
    a: "Yes. Business websites with services, opening hours, contact forms and a private staff inbox for enquiries are a supported starting point.",
  },
  {
    q: "Can I create mobile applications?",
    a: "AppForge produces responsive web applications that work on phones and tablets. Native mobile builds are not yet a supported output.",
  },
  {
    q: "Can I improve an existing project?",
    a: "Yes. Reopen a saved project and describe the change in plain language. AppForge applies the change and keeps the previous version so you can compare or restore it.",
  },
  {
    q: "How do Quick Improvements work?",
    a: "Quick Improvements are suggestions above the build box. Selecting one adds a complete engineering instruction to your own text. You can edit it, combine several, or remove it before you build. Selecting a suggestion never starts a build and never uses credits.",
  },
  {
    q: "How do build credits work?",
    a: "Each build reserves credits before it starts and settles once when it finishes. Unused reservations are released. Your plan includes an allowance, and the cost of a build is shown before you submit it.",
  },
  {
    q: "What happens when my credits run out?",
    a: "Building pauses. Your projects, previews and exports stay available. You can buy additional credits or move to a larger plan to continue.",
  },
  {
    q: "Can I purchase additional credits?",
    a: "Yes. Credit top-ups are a one-off purchase. AppForge never adds credits automatically and never charges you without your approval.",
  },
  {
    q: "Can I change my subscription?",
    a: "Yes. You can move between plans from your account area. Upgrades apply immediately; downgrades take effect at the end of the current billing period.",
  },
  {
    q: "Can I cancel my subscription?",
    a: "Yes, at any time. Your plan stays active until the end of the period you have already paid for, then returns to the free tier. Your projects are not deleted.",
  },
  {
    q: "Can I export my source code?",
    a: "Yes. Every project can be exported as a complete source archive with its dependencies, configuration and setup instructions, so it can be run independently of AppForge.",
  },
  {
    q: "Can I connect my own domain?",
    a: "Custom domains are supported for deployment targets you authorise. You connect your own hosting account and your own domain; AppForge never deploys to shared infrastructure on your behalf.",
  },
  {
    q: "Can I publish my application?",
    a: "You can prepare and deploy a project to a hosting account you authorise. Publishing is always an explicit action you take, never something AppForge does silently.",
  },
  {
    q: "Can I connect external services?",
    a: "Generated projects can call external APIs and webhooks. Credentials for those services belong to you and are stored as project secrets, not in the generated source.",
  },
  {
    q: "Can I build games with AppForge?",
    a: "Not yet. Game development depends on the TrillionEngine integration, which is still in development. It is not sold as an available capability today.",
  },
  {
    q: "How is my project information protected?",
    a: "Projects are owned by your account and scoped to you on the server, not just in the browser. Another customer cannot read, preview or export your project, even with a known project id.",
  },
  {
    q: "Who owns the software I create?",
    a: "You do. The source code generated for your project is yours to keep, modify and host wherever you choose.",
  },
  {
    q: "How do I contact AppForge support?",
    a: "Email hello@trillionaitech.com. Include your project name and, if a build failed, the build reference shown in the build log.",
  },
] as const;

/**
 * Frequently asked questions.
 *
 * Native <details>/<summary> rather than a scripted accordion: it is keyboard
 * accessible, works without JavaScript, and needs no dependency. Answers are
 * limited to implemented functionality — nothing here promises a capability the
 * engine cannot deliver today.
 */
export function FaqSection() {
  return (
    <section id="faq" className="forge-section border-b border-forge-border">
      <div className="forge-container">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="forge-h2">
            Questions?
            <br />
            Straight answers.
          </h2>
          <p className="forge-body mt-3">
            Everything you need to know about creating, improving and launching
            your next product with AppForge.
          </p>
        </div>

        <div className="mx-auto mt-8 max-w-3xl divide-y divide-forge-border rounded-card border border-forge-border bg-forge-surface">
          {FAQS.map((item, index) => (
            <details key={item.q} className="group px-5 py-4">
              <summary className="flex cursor-pointer list-none items-start gap-3 text-sm font-semibold text-forge-text-primary marker:content-none">
                <span className="mt-0.5 text-[11px] font-semibold tracking-[0.1em] text-forge-gold tabular-nums">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="flex-1">{item.q}</span>
                <span
                  aria-hidden="true"
                  className="mt-0.5 text-forge-text-muted transition-transform group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="mt-2 pl-7 text-sm leading-6 text-forge-text-muted">
                {item.a}
              </p>
            </details>
          ))}
        </div>

        <div className="mt-8 text-center">
          <a
            href="mailto:hello@trillionaitech.com?subject=AppForge%20Enquiry"
            className="forge-ghost-btn inline-flex px-5 py-2.5 text-sm font-semibold"
          >
            Contact AppForge
          </a>
          <p className="mt-3 text-sm text-forge-text-muted">
            hello@trillionaitech.com
          </p>
        </div>
      </div>
    </section>
  );
}
