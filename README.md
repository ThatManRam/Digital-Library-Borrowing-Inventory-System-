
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
    username VARCHAR(100) NOT NULL
        CHECK (char_length(trim(username)) >= 3),
    email VARCHAR(255) UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'user'
        CHECK (role IN ('user', 'librarian', 'admin')),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE books (
    id SERIAL PRIMARY KEY,
    title VARCHAR(255) NOT NULL
        CHECK (char_length(trim(title)) >= 1),
    quantity INTEGER NOT NULL DEFAULT 0
        CHECK (quantity >= 0 AND quantity <= 10000),
    author VARCHAR(255) NOT NULL
        CHECK (char_length(trim(author)) >= 1),
    category VARCHAR(255) NOT NULL
        CHECK (category IN (
            'Fiction',
            'Nonfiction',
            'Science',
            'History',
            'Technology',
            'Biography',
            'Mystery',
            'Fantasy',
            'Education'
        )),
    publish_date DATE,
    image TEXT
        CHECK (
            image IS NULL
            OR image = ''
            OR image LIKE '/images/%'
            OR image LIKE 'https://%'
        ),
    about TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE user_logs (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(100) NOT NULL,
    description TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE book_logs (
    id SERIAL PRIMARY KEY,
    book_id INTEGER,
    book_title VARCHAR(255),
    action VARCHAR(50) NOT NULL,
    changed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    changed_by_username VARCHAR(255),
    old_data JSONB,
    new_data JSONB,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (
        action <> 'ADDED'
        OR new_data IS NOT NULL
    ),
    CHECK (
        action <> 'DELETED'
        OR old_data IS NOT NULL
    ),
    CHECK (
        action <> 'EDITED'
        OR (old_data IS NOT NULL AND new_data IS NOT NULL)
    )
);

        CREATE TABLE IF NOT EXISTS borrowings (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
            borrowed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            returned_at TIMESTAMP,
            status VARCHAR(20) NOT NULL DEFAULT 'BORROWED',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

CREATE TABLE IF NOT EXISTS borrowed_books (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    book_id INTEGER REFERENCES books(id) ON DELETE CASCADE,
    quantity INTEGER DEFAULT 1,
    borrowed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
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
