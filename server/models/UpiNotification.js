import mongoose from "mongoose";

const upiNotificationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  type: { type: String, default: "upi_auto_saved" },
  title: { type: String, required: true },
  body: { type: String, required: true },
  amount: { type: Number, required: true },
  currency: { type: String, default: "INR" },
  description: { type: String, required: true },
  category: { type: mongoose.Schema.Types.ObjectId, ref: "Category", default: null },
  expense: { type: mongoose.Schema.Types.ObjectId, ref: "Expense", default: null },
  read: { type: Boolean, default: false, index: true },
  createdAt: { type: Date, default: Date.now },
});

upiNotificationSchema.index({ user: 1, createdAt: -1 });

export default mongoose.model("UpiNotification", upiNotificationSchema);
