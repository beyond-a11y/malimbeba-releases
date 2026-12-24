# Malimbe by Beyond A11y

Malimbe is among the most comprehensive accessibility toolkits made for AI coding agents. It brings a highly rigorous, end-user-focused accessibility practice to the place your team already writes code, so you can build, review and govern accessible interfaces against WCAG 2.2 Level A and AA, and against the European standard EN 301 549 when you choose it. Every tool is free for 30 days from first launch. The Skills also need a validation code, which is free for the trial. After the trial, a paid code is required. Rules-based. Runs locally. Audits only the URLs or code you give it.

## Features

- **Build:** your agent starts from sound accessibility practice.
- **Review:** a highly rigorous review of live, internal and unpublished work, ordered by how much each problem gets in a person's way.
- **Govern:** one consistent standard, with evidence behind every release decision.
- **Skills:** expert judgment from accessibility practitioners. They open with a validation code (free for the trial).

Automated checks are necessary but not sufficient. Every audit report says what a person still needs to check.

## Installation

```
/plugin marketplace add beyond-a11y/malimbeba-releases
/plugin install malimbe@beyond-a11y
```

Requires Node.js 20 or later. Browser-based audits use an installed Chrome or Edge; ask your agent to check that Malimbe's browser is ready.

## Configuration

The tools need no configuration during the 30-day trial, which starts at first launch. To open the Skills, order the free trial code on the [product page](https://www.beyond-a11y.com/product-page/malimbe-by-beyond-a11y) and set `MALIMBEBA_LICENSE_KEY` to it. After the trial, set it to the code from your purchase.

## Privacy Policy

Malimbe runs on your computer. It sends no telemetry and has no account or sign-in. It contacts the URLs you ask it to audit. With a subscription code it also checks that code online at activation and each renewal, sending the code and an anonymous fingerprint of the computer. It stores its trial start date, your validation code if you add one, and audit evidence files in a local `.malimbeba` folder. Full policy: https://beyond-a11y.github.io/malimbeba-releases/privacy/

## Support

info@beyond-a11y.com
