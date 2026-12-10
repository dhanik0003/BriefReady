import type { Raw } from "@briefready/contracts";

export const clientRequest = {
  title: "Event booking",
  category: "Web development",
  request: "Build a booking portal for community events. No user accounts. Every attendee must have a personal account.",
} as const;

export const providerOutput: Raw = {
  requirements: [
    { title: "Booking portal", category: "Objective", description: "Build a booking portal for community events.", importance: "HIGH", status: "CONFIRMED", quote: "Build a booking portal for community events.", question: "Which events are in scope?" },
    { title: "Exclude accounts", category: "Functional", description: "No user accounts.", importance: "HIGH", status: "CONFIRMED", quote: "No user accounts.", question: "Who can use the portal?" },
    { title: "Require accounts", category: "Functional", description: "Every attendee must have a personal account.", importance: "HIGH", status: "CONFIRMED", quote: "Every attendee must have a personal account.", question: "What account features are required?" },
  ],
  conflicts: [{ first: 1, second: 2, severity: "HIGH", explanation: "The request both excludes and requires user accounts." }],
};
