// Compatibility route for the existing admin sign-in form.
// Uses the independent, short-lived administrator session rather than a learner session.
export { onRequestPost } from './auth/login.js';
