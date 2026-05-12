
# 📚 Digital Library Borrowing & Inventory System

A secure digital library system that allows users to browse, borrow, and return books, while providing librarians with tools to manage inventory and track activity.

---

## 🚀 Features

* 🔐 Secure user authentication (login & registration)
* 📖 Browseable book catalog
* 📥 Book checkout & return system
* 🧑‍💼 Librarian dashboard for inventory management
* 📝 Activity log for tracking user actions

---

## 🛠️ Installation

### Prerequisites

Make sure you have the following installed:

* [Node.js](https://nodejs.org/)
* PostgreSQL

---

### Install Dependencies

Run the following command:

```bash
npm install express bcrypt pg jsonwebtoken dotenv cookie-parser validator
```

---

## ⚙️ Environment Configuration

Create a `.env` file in the root directory and add the following:

```env
SECRET_KEY=
PORT=
DB_USER=
DB_PASSWORD=
DB_PORT=
DB_NAME=
```

### 🔑 Variable Details

* `SECRET_KEY` → Used for authentication and encryption (JWT)
* `PORT` → Port the server will run on
* `DB_USER` → PostgreSQL username
* `DB_PASSWORD` → PostgreSQL password
* `DB_PORT` → Database port (default: 5432)
* `DB_NAME` → Name of your database

⚠️ **Important:**
Never commit your `.env` file to GitHub. Add it to your `.gitignore` to keep sensitive data secure.

---

### ⚙️ Database Creation

The database is created in the code.

---


### ⚙️ Creating a Librarian
UPDATE users
SET role = 'librarian'
WHERE email = 'librarian@example.com';

---
## ▶️ Running the Application

Start the development server with:

```bash
npm run devStart
```

✅ Make sure:

* Your PostgreSQL database is running
* Your `.env` variables are correctly configured

---

## 🔒 Security Notes

* Keep your `SECRET_KEY` private
* Do not expose database credentials
* Avoid making the repository public if it contains sensitive configurations

---
