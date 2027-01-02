# Malimbe release notes

Highlights of each release of Malimbe by Beyond-A11y, and anything you need to do
when you upgrade. Questions about a change: info@beyond-a11y.com.

## 0.12.0 (2027-01-01)

- **Check a vendor's VPAT.** Load the report as a PDF, Word or web page file, and see how the
  levels it states compare with what Malimbe finds on the product's own pages. Anything Malimbe
  can't read for certain is listed for you to compare by hand. It doesn't prove a vendor's claim:
  a person still needs to check.
- Conformance reports can include EN 301 549 when you choose it. WCAG alone stays the default.
- Required fields on Malimbe's own pages are marked with an asterisk.
- The page for reviewing a conformance report fits a narrow screen when your project's folder path
  is long.
- Updated third-party libraries.

## 0.11.6 (2027-01-01)

- A conformance report now fits a narrow screen when a page address in it is long.
- The page for reviewing a conformance report can be reached from Malimbe's other pages, and
  leads back to them.
- Keyboard review no longer reports a focus-order problem on a page that moves focus when it
  loads.
- Updated third-party libraries.

## 0.11.5 (2026-12-31)

**If you built a conformance report with an earlier version, build it again before you rely on
it or share it.** Earlier versions could:

- say "Supports" for something that had not been fully checked, or leave out that some pages
  were not checked;
- leave a name in a redacted report when the page wrote that name in a different way.

Also in this release:

- Keyboard review no longer reports a focus-order problem when the page only scrolled.
- Reviewing a demo no longer gives access to a neighbouring folder with a similar name.
- Malimbe's own pages are easier to use: clearer text in the dark theme, a better fit on narrow
  screens, and keyboard focus that stays where you left it.
- When you review pages behind a sign-in, Malimbe now warns you before the sign-in ends and lets
  you stay signed in.
- The page for reviewing a conformance report is included again.
- Enterprise plans: support replies within 3 business days.

## 0.11.3 (2026-12-25)

- Clearer messages when a site's bot protection stops a review. Malimbe now says whether the site
  showed a check you can complete or blocked the page outright, and, behind the sign-in, what may
  have caused a refusal and how to find out.

## 0.11.2 (2026-12-24)

- Clearer, shorter product information and release notes.
- Fixed: a broken link in the tutorial.
- Reviews and results work the same as in 0.11.1.

## 0.11.1 (2026-12-24)

- More dependable on busy or slower computers.

## 0.11.0 (2026-12-23)

- **Accessibility review reaches behind the sign-in.** You sign in yourself. Malimbe and
  your AI assistant never handle the password, and Malimbe masks personal details in results by
  default. Automatic masking can miss some, so use a test account where you can.
- More control over which pages a site review covers.

## 0.10.0 (2026-12-23)

- **European coverage.** Choose WCAG 2.2, the European standard EN 301 549, or both.
- Clearer, more readable reports, and conformance report PDFs built to a higher
  accessibility standard.
- Fixed: Malimbe in Claude Desktop could refuse to run when the optional code box was
  left blank.

## 0.9.0 (2026-12-17)

- **Ready for enterprise review.** Stronger security, support for company networks, and
  documentation for your security team.
- **Draft conformance reports**, ready for a qualified reviewer to finish.
- One seat now covers two computers for the same person.
- **Security: upgrade if you use an earlier version.** Earlier versions of the browser-only
  page (`malimbeba-ui`) let other websites open in the same browser run audits and read the results.
- **Action for containers and root accounts:** set `A11Y_BROWSER_NO_SANDBOX=1`, or
  browser audits stop with a message that says so. See CONFIG.md.

## 0.8.0 to 0.8.2 (2026-12-15 to 2026-12-16)

- **A deeper, more rigorous review**, with fewer false alarms. Results can differ from
  earlier versions, so run your audits again after you upgrade.
- Every report now says plainly what still needs a person to check.
- Subscriptions renew by themselves while the plan is paid.
- **Action:** Malimbe now needs Node.js 20 or later.

## 0.7.0 (2026-12-13)

- Practitioner Skills now open with your validation code. The trial code is free.

## 0.6.0 and 0.6.1 (2026-11-18 to 2026-12-08)

- Install from the tools you already use.
- A new look, with accessibility fixes to Malimbe's own screens.

## 0.5.0 and 0.5.1 (2026-11-16 to 2026-11-17)

- **Know where each fix belongs**, so the right team gets the right work.
- **Action if you automate on results:** a site review that couldn't cover every page is
  now reported as incomplete. Treat only a pass as a pass.

## 0.4.0 to 0.4.4 (2026-09-28 to 2026-10-23)

- First public releases, with a browser-only option for people without a coding agent.
