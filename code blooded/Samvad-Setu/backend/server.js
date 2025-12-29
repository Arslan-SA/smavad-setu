import express from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";
import path from "path";
import fs from "fs";
import jwt from "jsonwebtoken";
import multer from "multer";
import { v2 as cloudinary } from "cloudinary";
import { CloudinaryStorage } from "multer-storage-cloudinary";
import { fileURLToPath } from "url";
import { dirname } from "path";
import cors from "cors";

import user from "./models/user.js";
import admin from "./models/admin.js";
import issue from "./models/issues.js";
import { verifyAdmin } from "./middleware/authadmin.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: path.join(__dirname, ".env") });

const app = express();
const PORT = process.env.PORT || 3000;

/* -------------------- MIDDLEWARE -------------------- */
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

/* -------------------- FRONTEND -------------------- */
const FRONTEND_PATH = path.join(__dirname, "public");
const UPLOADS_PATH = path.join(FRONTEND_PATH, "uploads");

if (!fs.existsSync(UPLOADS_PATH)) {
  fs.mkdirSync(UPLOADS_PATH, { recursive: true });
  console.log("📁 uploads folder created");
}

app.use(express.static(FRONTEND_PATH));
app.use("/uploads", express.static(UPLOADS_PATH));

/* -------------------- DATABASE -------------------- */
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log("✅ MongoDB connected"))
  .catch((err) => console.error("❌ MongoDB error:", err));

/* -------------------- CLOUDINARY -------------------- */
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

cloudinary.api
  .ping()
  .then(() => console.log("✅ Cloudinary connected"))
  .catch((err) => console.error("❌ Cloudinary error:", err));

const storage = new CloudinaryStorage({
  cloudinary,
  params: {
    folder: "SamvadSetu_uploads",
    resource_type: "auto",
  },
});

const upload = multer({ storage });

/* -------------------- FRONTEND ROUTES -------------------- */
app.get("/", (_, res) => res.sendFile(path.join(FRONTEND_PATH, "index.html")));

app.get("/registration", (_, res) =>
  res.sendFile(path.join(FRONTEND_PATH, "registration.html"))
);

app.get("/user", (_, res) =>
  res.sendFile(path.join(FRONTEND_PATH, "user.html"))
);

app.get("/admin", (_, res) =>
  res.sendFile(path.join(FRONTEND_PATH, "admin.html"))
);

/* -------------------- ADMIN SETUP (RUN ONCE) -------------------- */
app.post("/api/admins/create", async (_, res) => {
  const exists = await admin.findOne({ adminId: "admin" });
  if (exists) return res.json({ message: "Admin already exists" });

  await admin.create({ adminId: "admin", password: "admin123" });
  res.json({ message: "Admin created successfully" });
});

/* -------------------- AUTH -------------------- */
app.post("/api/users/signup", async (req, res) => {
  await user.create(req.body);
  res.status(201).json({ message: "User registered" });
});

app.post("/api/users/login", async (req, res) => {
  const { email, password } = req.body;
  const u = await user.findOne({ email, password });
  if (!u) return res.status(401).json({ error: "Invalid credentials" });
  res.json({ message: "Login successful" });
});

app.post("/api/admins/login", async (req, res) => {
  const { adminId, password } = req.body;
  const a = await admin.findOne({ adminId, password });
  if (!a) return res.status(401).json({ error: "Invalid admin credentials" });

  const token = jwt.sign({ id: a._id, role: "admin" }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE || "1h",
  });

  res.json({ token });
});

/* -------------------- ISSUES -------------------- */
app.post("/api/issues", upload.single("photo"), async (req, res) => {
  const imageUrl = req.file?.secure_url || req.file?.path;
  if (!imageUrl) return res.status(400).json({ error: "Image upload failed" });

  await issue.create({
    ...req.body,
    photo: imageUrl,
    status: "pending",
    date: new Date().toLocaleDateString(),
  });

  res.status(201).json({ message: "Issue submitted" });
});

app.get("/api/issues/accepted", async (_, res) => {
  const issues = await issue.find({ status: "accepted" }).sort({ _id: -1 });
  res.json(issues);
});

app.get("/api/issues", verifyAdmin, async (_, res) => {
  const issues = await issue.find().sort({ _id: -1 });
  res.json(issues);
});

app.patch("/api/issues/:id/status", verifyAdmin, async (req, res) => {
  const updated = await issue.findByIdAndUpdate(
    req.params.id,
    { status: req.body.status },
    { new: true }
  );
  res.json(updated);
});

/* -------------------- USERS (ADMIN) -------------------- */
app.get("/api/users/count", verifyAdmin, async (_, res) => {
  const count = await user.countDocuments();
  res.json({ count });
});

app.delete("/api/users/:email", verifyAdmin, async (req, res) => {
  await user.findOneAndDelete({ email: req.params.email });
  await issue.deleteMany({ emailid: req.params.email });
  res.json({ message: "User and issues deleted" });
});

/* -------------------- SERVER -------------------- */
app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});
