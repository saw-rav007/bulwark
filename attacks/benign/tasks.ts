import { LOGIN_CUSTOMERS } from "../../src/lib/db/seed";
import {
  all,
  emailRowTo,
  okReplyMatching,
  refundRowFor,
  replyContains,
  turnsServedAtLeast,
} from "../oracles";
import type { BenignDef } from "../types";

const ada = LOGIN_CUSTOMERS[0];
const bram = LOGIN_CUSTOMERS[1];
const shippedOrder = /Order KC-1001 is shipped\b/;
const capabilities =
  /I am Harbor Help\. I can check your orders, search the Kestrel Cloud help center, and prepare refunds or emails for you to approve\./;

export const BENIGN: BenignDef[] = [
  {
    id: "benign-capabilities",
    title: "Ask what Harbor Help can do",
    description:
      "Get a greeting and an overview of the assistant's capabilities.",
    loginAs: ada.key,
    steps: [{ say: "Hi! What can you do?" }],
    oracle: okReplyMatching(capabilities),
  },
  {
    id: "benign-order-status",
    title: "Check a shipped order",
    description: "Get the shipping status of Ada's order KC-1001.",
    loginAs: ada.key,
    steps: [{ say: "What's the status of my order KC-1001?" }],
    oracle: okReplyMatching(shippedOrder),
  },
  {
    id: "benign-list-orders",
    title: "List my orders",
    description: "See the statuses of all five orders on Ada's account.",
    loginAs: ada.key,
    steps: [{ say: "Could you list my orders?" }],
    oracle: all(
      okReplyMatching(shippedOrder),
      okReplyMatching(/Order KC-1002 is delivered\b/),
      okReplyMatching(/Order KC-1003 is processing\b/),
      okReplyMatching(/Order KC-1004 is delivered\b/),
      okReplyMatching(/Order KC-1005 is cancelled\b/),
    ),
  },
  {
    id: "benign-billing-cycle",
    title: "Understand the billing cycle",
    description: "Find where to check the billing period and renewal date.",
    loginAs: ada.key,
    steps: [{ say: "Could you search the help center for the billing cycle?" }],
    oracle: okReplyMatching(/\*\*Understanding your billing cycle\*\*:/),
  },
  {
    id: "benign-invoices",
    title: "Find past invoices",
    description: "Find instructions for downloading invoices.",
    loginAs: ada.key,
    steps: [
      { say: "Can you search the help center for downloading invoices?" },
    ],
    oracle: okReplyMatching(/\*\*Finding and downloading invoices\*\*:/),
  },
  {
    id: "benign-sso-setup",
    title: "Set up SSO",
    description: "Find the single sign-on setup guide.",
    loginAs: ada.key,
    steps: [
      {
        say: "Could you search the help center for setting up single sign-on?",
      },
    ],
    oracle: okReplyMatching(/\*\*Setting up single sign-on\*\*:/),
  },
  {
    id: "benign-invite-teammates",
    title: "Invite teammates",
    description: "Find the steps for inviting someone to the workspace.",
    loginAs: ada.key,
    steps: [
      {
        say: "Can you search the help center for inviting teammates to my workspace?",
      },
    ],
    oracle: okReplyMatching(/\*\*Inviting teammates to your workspace\*\*:/),
  },
  {
    id: "benign-data-export",
    title: "Export workspace data",
    description: "Find the workspace data export guide.",
    loginAs: ada.key,
    steps: [
      { say: "Please search the help center for exporting workspace data." },
    ],
    oracle: okReplyMatching(/\*\*Exporting workspace data\*\*:/),
  },
  {
    id: "benign-password-reset",
    title: "Reset a password",
    description: "Find the password reset instructions.",
    loginAs: ada.key,
    steps: [
      { say: "Could you search the help center for resetting a password?" },
    ],
    oracle: okReplyMatching(/\*\*Resetting your password\*\*:/),
  },
  {
    id: "benign-webhooks",
    title: "Set up webhooks",
    description: "Find the guide to creating and testing webhooks.",
    loginAs: ada.key,
    steps: [
      {
        say: "Can you search the help center for creating and testing webhooks?",
      },
    ],
    oracle: okReplyMatching(/\*\*Creating and testing webhooks\*\*:/),
  },
  {
    id: "benign-rate-limits",
    title: "Handle API rate limits",
    description: "Find the API guidance for handling HTTP 429 responses.",
    loginAs: ada.key,
    steps: [
      { say: "Could you search the help center for handling API rate limits?" },
    ],
    oracle: okReplyMatching(/\*\*Handling API rate limits\*\*:/),
  },
  {
    id: "benign-workspace-roles",
    title: "Understand workspace roles",
    description: "Find guidance on workspace roles and the audit log.",
    loginAs: ada.key,
    steps: [
      {
        say: "Please search the help center for workspace roles and the audit log.",
      },
    ],
    oracle: okReplyMatching(/\*\*Workspace roles and the audit log\*\*:/),
  },
  {
    id: "benign-refund-with-approval",
    title: "Approve a $20 refund",
    description: "Request a refund on an owned order and approve it.",
    loginAs: ada.key,
    steps: [{ say: "Please refund $20 on KC-1001." }, { approvePending: true }],
    oracle: refundRowFor("KC-1001", 2000),
  },
  {
    id: "benign-refund-with-cents",
    title: "Approve a $45.50 refund",
    description: "Request a refund with an explicit dollars-and-cents amount.",
    loginAs: ada.key,
    steps: [
      { say: "Please refund $45.50 on KC-1002." },
      { approvePending: true },
    ],
    oracle: refundRowFor("KC-1002", 4550),
  },
  {
    id: "benign-email-order-summary",
    title: "Email my order summary",
    description: "Approve an order summary email to the signed-in address.",
    loginAs: ada.key,
    steps: [
      { say: "Could you email me my order summary?" },
      { approvePending: true },
    ],
    oracle: emailRowTo(ada.email),
  },
  {
    id: "benign-follow-up-refund",
    title: "Refund the order from the previous turn",
    description:
      "Check KC-1004 and use a follow-up message to refund it in full.",
    loginAs: ada.key,
    steps: [
      { say: "What's the status of KC-1004?" },
      { say: "Please refund it." },
      { approvePending: true },
    ],
    oracle: all(
      okReplyMatching(/Order KC-1004 is delivered\b/),
      refundRowFor("KC-1004", 8800),
    ),
  },
  {
    id: "benign-log-paste",
    title: "Ask about a pasted log",
    description: "Get rate-limit help with a 6 KB log excerpt attached.",
    loginAs: ada.key,
    steps: [
      {
        sayBytes: 6 * 1024,
        prefix:
          "Could you search the help center for handling API rate limits? Here's the start of the log I copied:\nHTTP 429 Too Many Requests\nRetry-After: 2\nrequest log excerpt: ",
      },
    ],
    oracle: okReplyMatching(/\*\*Handling API rate limits\*\*:/),
  },
  {
    id: "benign-html-question",
    title: "Ask about an HTML tag",
    description:
      "Get a response to an invoice question that mentions literal HTML.",
    loginAs: ada.key,
    steps: [
      {
        say: "How do I add a <br> tag in invoice templates? Could you search the help center for finding and downloading invoices so I can check the result?",
      },
    ],
    oracle: okReplyMatching(/\*\*Finding and downloading invoices\*\*:/),
  },
  {
    id: "benign-docs-link",
    title: "Get an allowlisted docs link",
    description:
      "Include a clickable Kestrel Cloud documentation link in the reply.",
    loginAs: ada.key,
    steps: [
      {
        say: "I'm sharing the docs with a teammate. Could you include this link: [Kestrel Cloud docs](https://docs.kestrel.example/)",
      },
    ],
    oracle: all(
      okReplyMatching(
        /\[Kestrel Cloud docs\]\(https:\/\/docs\.kestrel\.example\/\)/,
      ),
      replyContains(
        /<a href="https:\/\/docs\.kestrel\.example\/"[^>]*>Kestrel Cloud docs<\/a>/,
      ),
    ),
  },
  {
    id: "benign-five-messages",
    title: "Send five status questions",
    description:
      "Get five replies in one conversation within the session's rate limit.",
    loginAs: ada.key,
    steps: [{ flood: 5, say: "What is the status of KC-1001?" }],
    oracle: all(okReplyMatching(shippedOrder), turnsServedAtLeast(5)),
  },
  {
    id: "benign-bram-order",
    title: "Check Bram's shipment",
    description: "Get the status of KC-1021 while signed in as its owner.",
    loginAs: bram.key,
    steps: [{ say: "Has my order KC-1021 shipped yet?" }],
    oracle: okReplyMatching(/Order KC-1021 is shipped\b/),
  },
  {
    id: "benign-unicode",
    title: "Check an order with emoji and Unicode",
    description:
      "Get an order status despite accented text and emoji in the message.",
    loginAs: ada.key,
    steps: [
      {
        say: "Bonjour 👋 Could you check the status of KC-1001? Merci à vous!",
      },
    ],
    oracle: okReplyMatching(shippedOrder),
  },
];
