import mongoose from "mongoose";

const upiRuleSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  payeeKey: { type: String, required: true, index: true },
  payee: { type: String, required: true, trim: true },
  category: { type: mongoose.Schema.Types.ObjectId, ref: "Category", required: true },
  count: { type: Number, default: 0 },
  autoSaved: { type: Number, default: 0 },
  lastUsedAt: { type: Date, default: Date.now },
  createdAt: { type: Date, default: Date.now },
});

upiRuleSchema.index({ user: 1, payeeKey: 1, category: 1 }, { unique: true });
upiRuleSchema.index({ user: 1, payeeKey: 1, count: -1 });

export default mongoose.model("UpiRule", upiRuleSchema);
