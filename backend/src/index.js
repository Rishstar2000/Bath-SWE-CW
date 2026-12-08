require("dotenv").config();
const express = require("express");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

// Quick check that the server is running
app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

// Routes
app.use("/api/auth", require("./routes/auth").router);
app.use("/api/me", require("./routes/me"));
app.use("/api/inventory", require("./routes/inventory"));
app.use("/api/budget", require("./routes/budget"));
app.use("/api/transactions", require("./routes/transactions"));

// Every error uses the shape agreed in the API contract
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({
    error: {
      code: err.code || "SERVER_ERROR",
      message: err.message || "Something went wrong",
    },
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Scran API running on http://localhost:${PORT}`);
});
