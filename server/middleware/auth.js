import jwt from "jsonwebtoken";
import User from "../models/User.js";

const auth = async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ message: "No token provided" });
  }

  let payload;
  try {
    const token = header.slice(7).trim();
    if (!token) return res.status(401).json({ message: "No token provided" });
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: "Invalid token" });
  }

  try {
    const user = await User.findById(payload.id).select("-passwordHash").lean();
    if (!user) return res.status(401).json({ message: "User not found" });
    req.user = user;
    req.userId = user._id;
    next();
  } catch (err) {
    if (err?.name === "CastError") {
      return res.status(401).json({ message: "Invalid token" });
    }
    // A database hiccup is not an invalid session. Returning 401 here would
    // make the client delete its saved token and log the user out.
    console.error("Auth lookup failed:", err?.message || err);
    res.status(503).json({ message: "Service temporarily unavailable. Please try again." });
  }
};

export default auth;