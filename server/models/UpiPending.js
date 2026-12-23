import mongoose from "mongoose";

const upiPendingSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  amount: { type: Number, required: true, min: 0 },
  currency: { type: String, default: "INR" },
  description: { type: String, required: true, trim: true },
  type: { type: String, enum: ["expense", "income"], default: "expense" },
  date: { type: Date, default: Date.now },
  payeeKey: { type: String, required: true, index: true },
  source: { type: String, default: "upi" },
  externalId: { type: String },
  status: { type: String, enum: ["pending", "saved", "dismissed"], default: "pending", index: true },
  expense: { type: mongoose.Schema.Types.ObjectId, ref: "Expense", default: null },
  resolvedCategory: { type: mongoose.Schema.Types.ObjectId, ref: "Category", default: null },
  createdAt: { type: Date, default: Date.now },
  resolvedAt: { type: Date, default: null },
});

upiPendingSchema.index({ user: 1, status: 1, date: -1 });
upiPendingSchema.index(
  { user: 1, externalId: 1 },
  { unique: true, partialFilterExpression: { externalId: { $type: "string" } } }
);

export default mongoose.model("UpiPending", upiPendingSchema);
