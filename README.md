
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

CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(100) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'user',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE books (
    id SERIAL PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 0,
    author VARCHAR(255) NOT NULL,
    publish_date DATE,
    image TEXT,
    about TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE user_logs (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(100) NOT NULL,
    description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE borrowings (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    borrowed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    returned_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);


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
