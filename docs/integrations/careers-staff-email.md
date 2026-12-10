# Careers: is this email an active Portal user?

`POST /api/integrations/staff-email`, backend-only, for the **Ecommerce** System (Basic `Ecommerce:<backend secret>`, the same credentials as `payment-details`). Careers asks it before letting a signed-in Applicant apply: someone who works at Bren Raphael's cannot apply for another job with the same email, and is sent to the Portal instead.

- Body: `{ "email": "<address>" }`, trimmed and compared ignoring case. POST keeps the email out of URLs and logs.
- Answer: `{ "staff": true }` when a Portal user has that email and is active (not Deleted, access not cut off now); otherwise `{ "staff": false }`. Nothing else about the user leaves the Portal.
- `401` for any other System or a wrong secret, `400` without a usable email, `503` when the directory cannot be read. Careers treats anything but `200` as "not known to be staff" and still checks HRMS's current Employees itself.
