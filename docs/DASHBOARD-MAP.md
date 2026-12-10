# AGRICULMS dashboard navigation

| Role | Existing destinations in the redesigned dashboard |
| --- | --- |
| Farmer | Advisory → own questions and new form. Farm supplies → catalogue, details and ordering. My orders → order history. My crops → publish, edit and close. Buying requirements → respond with a listing. Purchase enquiries → view and reply. Market prices → secondary link. Weather → public updates. |
| Officer | New questions, Assigned to me and Answered → advisory queue filtered by status. Recent work → individual case, assignment, reply and history. |
| Vendor | Products and machinery → catalogue and editing. New advertisement → publishing form. Low stock → filtered inventory. Incoming orders → placed orders. Sales overview → current-month delivered-order totals. Product enquiries → workspace menu. |
| Buying Company | Find crops → searchable listings. Publish buying requirement and My requirements → publication form and saved requirements. Sent enquiries and Farmer replies → enquiry history and answered enquiries. |
| Administrator | Pending approvals → pending users. Users → account management. Market prices → price administration. Platform activity → audit history. System status → health checks. Owner Admin Center → crop, product, order and enquiry monitoring and demo controls. |

The header keeps language, notifications where available, profile and sign-out. The demo control keeps the current session and uses the existing role-switching endpoints.

For a focused browser run with screenshots, configure the separate test frontend and database as described in the root README, then run:

```powershell
$env:BROWSER_CHANNEL = 'chrome'
$env:AGRICULMS_DASHBOARD_ONLY = '1'
$env:AGRICULMS_CAPTURE_DIR = '.tools/browser-qa/dashboard-redesign'
node.exe backend/tests/browser-workflows.mjs
```
