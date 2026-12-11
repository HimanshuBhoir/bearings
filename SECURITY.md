# Security

## Report a problem

Do not open a public issue for a security problem. Use **Report a vulnerability** on the Security tab of this repository. It opens a private report that only the maintainer sees.

Give the version, what you did and what happened. You get a reply in seven days or less.

## What counts

- A way to make bearings write outside `repos/` and `notes/` of the map.
- A way to make a change reach the reviewed branch of a shared map without a pull request, when `review` is `pr`.
- A secret that the check in `server/check.js` must find and does not. Give the pattern, not a real secret.
- A way to make bearings run a command, or send data to a place other than the git remote of the map.

## What bearings does not protect against

The text of the map is read by each agent that uses the map. A person with the right to merge into the map can write text that misleads those agents. bearings labels the map as reference and makes each change a pull request, but the review is yours. Give the right to merge to people that you trust with your code.
