import { dispatch } from "../express-messages.mjs";
export const config = { schedule: "* * * * *" };
export default async function () {
  await dispatch(process.env);
}
