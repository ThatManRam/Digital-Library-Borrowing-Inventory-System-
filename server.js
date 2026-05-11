const express = require("express");
const bcrypt = require("bcrypt");
const pg = require("pg");
const jwt = require("jsonwebtoken");
const dotenv = require("dotenv");
const validator = require("validator");
const crypto = require("crypto");

require("dotenv").config();

const app = express()
const port = process.env.PORT || 3000;


const pool = new pg.Pool({
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    database: process.env.DB_NAME

});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static("public"));

const cookieParser = require("cookie-parser");
app.use(cookieParser());


app.get('/',(req, res)=> {
    res.render("index.ejs")

});

app.get('/About',(req, res)=> {
    res.render("about.ejs")

});

app.get('/Library',verifyToken,authorizeRoles("user"),(req, res)=> {
    res.render("LibraryUser.ejs", {
        username: req.user.username

    });

});

app.get('/Librarian', verifyToken, authorizeRoles("librarian"), (req, res) => {
    res.render("LibraryLibrarian.ejs", {
        username: req.user.username
    });
});

//This will reference the Login page
app.get('/Login',(req, res)=> {
    res.render("Login.ejs")
});

//This will post data sent from them to you- > they send their user name and password from the client to the server
 app.post("/Login", async (req, res) => {
    try {
        const { email, password } = req.body;

        const result = await pool.query(
            "SELECT * FROM users WHERE email = $1",
            [email]
        );

        const user = result.rows[0];

        if (!user) {
            return res.status(400).json({ message: "Invalid Credentials" });
        }

        const isPasswordMatch = await bcrypt.compare(password, user.password);

        if (!isPasswordMatch) {
            return res.status(400).json({ message: "Invalid Credentials" });
        }

        const token = jwt.sign(
            {
                userId: user.id,
                username: user.username,
                email: user.email,
                role: user.role
            },
            process.env.SECRET_KEY,
            { expiresIn: "2h" }
        );

        res.cookie("token", token, {
         httpOnly: true,
         sameSite: "lax",   // CHANGE THIS
         secure: false,     // ONLY if not HTTPS
        maxAge: 12 * 60 * 60 * 1000
});

        res.json({
            role: user.role
        });

    } catch (error) {
        console.error(error.message);
        res.status(500).send("Server Error");
    }
});



app.get('/Register',(req, res)=> {
    res.render("Register.ejs")
});

app.post("/Register", async (req, res) => {
    try {
        const { username, email, password } = req.body;

        const hashedPassword = await bcrypt.hash(password, 10);

        const result = await pool.query(
            "INSERT INTO users (username, email, password) VALUES ($1, $2, $3) RETURNING *",
            [username, email, hashedPassword]
        );

        res.status(201).json({
            message: "User created",
            user: result.rows[0]
        });

    } catch (error) {
        console.error(error.message);

        // duplicate email error
        if (error.code === "23505") {
            return res.status(400).json({
                message: "Email already exists"
            });
        }

        res.status(500).send("Server Error");
    }
});
function verifyToken(req, res, next) {
    const authHeader = req.headers.authorization;
    const headerToken = authHeader && authHeader.split(" ")[1];

    const cookieToken = req.cookies && req.cookies.token;

    const token = headerToken || cookieToken;

    if (!token) {
        return res.status(401).json({ message: "Missing token" });
    }

    try {
        const decoded = jwt.verify(token, process.env.SECRET_KEY);
        req.user = decoded;
        next();
    } catch (error) {
        console.error("Token verification failed:", error.message);
        res.status(401).json({ message: "Invalid token" });
    }
}
function authorizeRoles(...allowedRoles) {
    return (req, res, next) => {
        if (!allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                message: "Access denied"
              
            });
        }

        next();
    };
}

app.get("/userinfo", verifyToken,authorizeRoles("admin"), (req,res) =>{
    res.json({user:req.user});
});

app.get('/logout', (req, res) => {
    res.clearCookie('token');
    res.redirect('/Login');
});

app.get("/api/books", verifyToken,authorizeRoles("librarian"), async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT
                books.*,
                COALESCE(SUM(borrowed_books.quantity), 0)::int AS reserve_count,
                COALESCE(SUM(borrowed_books.quantity), 0)::int AS borrow_count
             FROM books
             LEFT JOIN borrowed_books ON borrowed_books.book_id = books.id
             GROUP BY books.id
             ORDER BY books.id DESC`
        );

        res.json(result.rows);

    } catch (error) {
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
    }
});

app.get("/api/public-books", async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT
                books.id,
                books.title,
                books.quantity,
                books.author,
                books.category,
                books.publish_date,
                books.image,
                books.about,
                books.created_at,
                COALESCE(SUM(borrowed_books.quantity), 0)::int AS reserve_count,
                COALESCE(SUM(borrowed_books.quantity), 0)::int AS borrow_count
             FROM books
             LEFT JOIN borrowed_books ON borrowed_books.book_id = books.id
             GROUP BY books.id
             ORDER BY books.id DESC`
        );

        res.json(result.rows);

    } catch (error) {
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
    }
});

app.get("/api/books/:id", verifyToken, async (req, res) => {
    try {
        const { id } = req.params;

        const result = await pool.query(
            "SELECT id, title, quantity, author, publish_date, image, about FROM books WHERE id = $1",
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: "Book not found" });
        }

        res.json(result.rows[0]);

    } catch (error) {
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
    }
});

app.post("/api/books", verifyToken, authorizeRoles("librarian"), async (req, res) => {
    try {
        // 1. Validate the input first (Checks if title/author are empty)
        const validationError = validateBookInput(req.body);
        if (validationError) {
            return res.status(400).json({ message: validationError });
        }

        // 2. Clean the input (Escapes HTML and ensures numbers are numbers)
        const cleanedBook = cleanBookInput(req.body);

        // 3. Insert into Database
        const result = await pool.query(
            `INSERT INTO books 
            (title, quantity, author, category, publish_date, image, about)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING *`,
            [
                cleanedBook.title,
                cleanedBook.quantity,
                cleanedBook.author,
                cleanedBook.category,
                cleanedBook.publish_date,
                cleanedBook.image,
                cleanedBook.about
            ]
);
        const newBook = result.rows[0];

        await logBookChange({
            bookId: newBook.id,
            bookTitle: newBook.title,
            action: "ADDED",
            changedBy: req.user.userId,
            changedByUsername: req.user.username,
            oldData: null,
            newData: newBook
        });

        res.status(201).json(newBook);


        
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
    }
});

app.put("/api/books/:id", verifyToken, authorizeRoles("librarian"), async (req, res) => {
    try {
        const validationError = validateBookInput(req.body);

        if (validationError) {
            return res.status(400).json({ message: validationError });
        }

        const { id } = req.params;
        const cleanedBook = cleanBookInput(req.body);

        const oldBookResult = await pool.query(
            "SELECT * FROM books WHERE id = $1",
            [id]
        );

        if (oldBookResult.rows.length === 0) {
            return res.status(404).json({ message: "Book not found" });
        }

        const oldBook = oldBookResult.rows[0];

        const result = await pool.query(
            `UPDATE books
             SET title = $1,
                 quantity = $2,
                 author = $3,
                 category = $4,
                 publish_date = $5,
                 image = $6,
                 about = $7
             WHERE id = $8
             RETURNING *`,
            [
                cleanedBook.title,
                cleanedBook.quantity,
                cleanedBook.author,
                cleanedBook.category,
                cleanedBook.publish_date,
                cleanedBook.image,
                cleanedBook.about,
                id
            ]
        );

        const updatedBook = result.rows[0];

        await logBookChange({
            bookId: updatedBook.id,
            bookTitle: updatedBook.title,
            action: "EDITED",
            changedBy: req.user.userId,
            changedByUsername: req.user.username,
            oldData: oldBook,
            newData: updatedBook
        });

        res.json(updatedBook);

    } catch (error) {
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
    }
});

app.delete("/api/books/:id", verifyToken, authorizeRoles("librarian"), async (req, res) => {
    try {
        const { id } = req.params;


        const oldBookResult = await pool.query(
            "SELECT * FROM books WHERE id = $1",
            [id]
        );

        if (oldBookResult.rows.length === 0) {
            return res.status(404).json({ message: "Book not found" });
        }

        const deletedBook = oldBookResult.rows[0];

        await pool.query(
            "DELETE FROM books WHERE id = $1 RETURNING *",
            [id]
        );

       
        await logBookChange({
            bookId: deletedBook.id,
            bookTitle: deletedBook.title,
            action: "DELETED",
            changedBy: req.user.userId,
            changedByUsername: req.user.username,
            oldData: deletedBook,
            newData: null
        }); 

        res.json({ message: "Book deleted" });

    } catch (error) {
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
    }
});

// Checkout a book
app.post("/api/checkout/:id", verifyToken, authorizeRoles("user"), async (req, res) => {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        const result = await borrowBookForUser(client, req.user, req.params.id);

        await client.query("COMMIT");

        res.status(201).json({
            message: "Book borrowed successfully",
            borrowing: result.borrowing
        });

    } catch (error) {
        await client.query("ROLLBACK");
        console.error(error.message);
        res.status(error.status || 500).json({ message: error.status ? error.message : "Server Error" });

    } finally {
        client.release();
    }
});

// Get user's checked out books
app.get("/api/mybooks", verifyToken, authorizeRoles("user"), async (req, res) => {
    try {
        const userId = req.user.userId;

        const result = await pool.query(`
            SELECT 
                borrowed_books.id,
                borrowed_books.id AS borrowing_id,
                borrowed_books.book_id,
                b.title,
                b.author,
                b.category,
                b.publish_date,
                b.image,
                b.about,
                borrowed_books.borrowed_at,
                borrowed_books.returned_at,
                borrowed_books.status
            FROM borrowed_books
            JOIN books b ON borrowed_books.book_id = b.id
            WHERE borrowed_books.user_id = $1
              AND borrowed_books.returned_at IS NULL
              AND COALESCE(borrowed_books.status, 'BORROWED') <> 'RETURNED'
            ORDER BY borrowed_books.borrowed_at DESC
        `, [userId]);

        res.json(result.rows);

    } catch (error) {
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
    }
});

app.get("/api/my-history", verifyToken, authorizeRoles("user"), async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT 
                borrowed_books.id,
                borrowed_books.user_id,
                borrowed_books.book_id,
                borrowed_books.borrowed_at,
                borrowed_books.returned_at,
                borrowed_books.status,
                b.title,
                b.author,
                b.category,
                b.publish_date,
                b.image,
                b.about
             FROM borrowed_books
             JOIN books b ON borrowed_books.book_id = b.id
             WHERE borrowed_books.user_id = $1
             ORDER BY borrowed_books.borrowed_at DESC`,
            [req.user.userId]
        );

        res.json(result.rows);

    } catch (error) {
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
    }
});

app.post("/api/books/:id/borrow", verifyToken, authorizeRoles("user"), async (req, res) => {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        const result = await borrowBookForUser(client, req.user, req.params.id);

        await client.query("COMMIT");

        res.status(201).json({
            message: "Book borrowed successfully",
            borrowing: result.borrowing
        });
    } catch (error) {
        await client.query("ROLLBACK");
        console.error(error.message);
        res.status(error.status || 500).json({ message: error.status ? error.message : "Server Error" });
    } finally {
        client.release();
    }
});

app.post("/api/books/return", verifyToken, authorizeRoles("user"), async (req, res) => {
    const client = await pool.connect();

    try {
        const { book_id, borrowing_id } = req.body;

        if (!book_id && !borrowing_id) {
            return res.status(400).json({ message: "book_id or borrowing_id is required" });
        }

        await client.query("BEGIN");

        const result = await returnBookForUser(client, req.user, {
            borrowingId: borrowing_id,
            bookId: book_id
        });

        await client.query("COMMIT");

        res.json({
            message: "Book returned successfully",
            borrowing: result.borrowing,
            book: result.book
        });
    } catch (error) {
        await client.query("ROLLBACK");
        console.error(error.message);
        res.status(error.status || 500).json({ message: error.status ? error.message : "Server Error" });
    } finally {
        client.release();
    }
});

app.put("/api/borrowings/:id/return", verifyToken, authorizeRoles("user"), async (req, res) => {
    const client = await pool.connect();

    try {
        const { id } = req.params;

        await client.query("BEGIN");

        const result = await returnBookForUser(client, req.user, {
            borrowingId: id
        });

        await client.query("COMMIT");

        res.json({
            message: "Book returned successfully",
            borrowing: result.borrowing,
            book: result.book
        });
    } catch (error) {
        await client.query("ROLLBACK");
        console.error(error.message);
        res.status(error.status || 500).json({ message: error.status ? error.message : "Server Error" });
    } finally {
        client.release();
    }
});

app.put("/api/borrowed-books/:id/return", verifyToken, authorizeRoles("user"), async (req, res) => {
    const client = await pool.connect();

    try {
        const { id } = req.params;

        await client.query("BEGIN");

        const result = await returnBookForUser(client, req.user, {
            borrowingId: id
        });

        await client.query("COMMIT");

        res.json({
            message: "Book returned successfully",
            borrowing: result.borrowing,
            book: result.book
        });
    } catch (error) {
        await client.query("ROLLBACK");
        console.error(error.message);
        res.status(error.status || 500).json({ message: error.status ? error.message : "Server Error" });
    } finally {
        client.release();
    }
});


app.get("/api/book-logs", verifyToken, authorizeRoles("librarian"), async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT *
             FROM book_logs
             ORDER BY created_at DESC`
        );

        res.json(result.rows);

    } catch (error) {
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
    }
});

app.get("/api/book-logs/verify", verifyToken, authorizeRoles("librarian"), async (req, res) => {
    try {
        const result = await pool.query(
            "SELECT * FROM book_logs ORDER BY id ASC"
        );

        const logs = result.rows;
        let previousHash = "GENESIS";

        for (const log of logs) {
            const logData = {
                bookId: log.book_id,
                bookTitle: log.book_title,
                action: log.action,
                changedBy: log.changed_by,
                changedByUsername: log.changed_by_username,
                oldData: log.old_data,
                newData: log.new_data
            };

            const expectedHash = createLogHash(previousHash, logData);

            if (log.previous_hash !== previousHash || log.current_hash !== expectedHash) {
                return res.status(200).json({
                    valid: false,
                    message: "Log integrity check failed",
                    bad_log_id: log.id
                });
            }

            previousHash = log.current_hash;
        }

        res.json({
            valid: true,
            message: "Book logs are valid"
        });

    } catch (error) {
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
    }
});


function createHttpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

async function borrowBookForUser(client, user, bookId) {
    const bookResult = await client.query(
        "SELECT * FROM books WHERE id = $1 FOR UPDATE",
        [bookId]
    );

    const oldBook = bookResult.rows[0];

    if (!oldBook) {
        throw createHttpError(404, "Book not found");
    }

    const activeBorrowing = await client.query(
        `SELECT id
         FROM borrowed_books
         WHERE user_id = $1
           AND book_id = $2
           AND returned_at IS NULL
           AND COALESCE(status, 'BORROWED') <> 'RETURNED'`,
        [user.userId, bookId]
    );

    if (activeBorrowing.rows.length > 0) {
        throw createHttpError(400, "You have already borrowed this book.");
    }

    if (Number(oldBook.quantity) <= 0) {
        throw createHttpError(400, "No copies are available to borrow.");
    }

    const updatedBookResult = await client.query(
        "UPDATE books SET quantity = quantity - 1 WHERE id = $1 RETURNING *",
        [bookId]
    );
    const updatedBook = updatedBookResult.rows[0];

    const borrowingResult = await client.query(
        `INSERT INTO borrowed_books (user_id, book_id, quantity, status)
         VALUES ($1, $2, 1, 'BORROWED')
         RETURNING *`,
        [user.userId, bookId]
    );
    const borrowing = borrowingResult.rows[0];

    await logUserAction(
        client,
        user.userId,
        "RESERVE",
        `${user.username} reserved ${oldBook.title}`
    );

    return {
        borrowing,
        book: updatedBook
    };
}

async function returnBookForUser(client, user, { borrowingId, bookId }) {
    const params = [user.userId];
    let borrowingFilter = "";

    if (borrowingId) {
        params.push(borrowingId);
        borrowingFilter = "AND borrowed_books.id = $2";
    } else if (bookId) {
        params.push(bookId);
        borrowingFilter = "AND borrowed_books.book_id = $2";
    } else {
        throw createHttpError(400, "book_id or borrowing_id is required");
    }

    const borrowingResult = await client.query(
        `SELECT borrowed_books.*, row_to_json(books) AS book
         FROM borrowed_books
         JOIN books ON books.id = borrowed_books.book_id
         WHERE borrowed_books.user_id = $1
           ${borrowingFilter}
           AND borrowed_books.returned_at IS NULL
           AND COALESCE(borrowed_books.status, 'BORROWED') <> 'RETURNED'
         ORDER BY borrowed_books.borrowed_at DESC
         LIMIT 1
         FOR UPDATE OF borrowed_books, books`,
        params
    );

    const borrowing = borrowingResult.rows[0];

    if (!borrowing) {
        throw createHttpError(404, "Active borrowing record not found");
    }

    const oldBook = borrowing.book;

    const updatedBookResult = await client.query(
        "UPDATE books SET quantity = quantity + 1 WHERE id = $1 RETURNING *",
        [borrowing.book_id]
    );
    const updatedBook = updatedBookResult.rows[0];

    const returnedBorrowingResult = await client.query(
        `UPDATE borrowed_books
         SET status = 'RETURNED', returned_at = CURRENT_TIMESTAMP
         WHERE id = $1
         RETURNING *`,
        [borrowing.id]
    );
    const returnedBorrowing = returnedBorrowingResult.rows[0];

    await logUserAction(
        client,
        user.userId,
        "RETURN",
        `${user.username} returned ${oldBook.title}`
    );

    return {
        borrowing: returnedBorrowing,
        book: updatedBook
    };
}


//used to clean :)
function cleanBookInput(book) {
    return {
        title: validator.escape(book.title || "").trim(),
        quantity: parseInt(String(book.quantity).trim(), 10),
        author: validator.escape(book.author || "").trim(),
        category: validator.escape(book.category || "").trim(),
        publish_date: book.publish_date || null,
        image: cleanImagePath(book.image),
        about: validator.escape(book.about || "").trim()
    };
}

//used to clean :)
function cleanImagePath(image) {
    if (!image) return "";

    const trimmedImage = image.trim();

    const isLocalImage = trimmedImage.startsWith("/images/");
    const isHttpsImage = trimmedImage.startsWith("https://");

    if (!isLocalImage && !isHttpsImage) {
        return "";
    }

    return trimmedImage;
}

//This function is for the logging
async function logBookChange({
    bookId,
    bookTitle,
    action,
    changedBy,
    changedByUsername,
    oldData = null,
    newData = null
}) {
    const lastLogResult = await pool.query(
        "SELECT current_hash FROM book_logs ORDER BY id DESC LIMIT 1"
    );

    const previousHash = lastLogResult.rows[0]?.current_hash || "GENESIS";



    const logData = {
            bookId,
            bookTitle,
            action,
            changedBy,
            changedByUsername,
            oldData,
            newData
    }

    const currentHash = createLogHash(previousHash, logData);

    await pool.query(
        `INSERT INTO book_logs
        (book_id, book_title, action, changed_by, changed_by_username, old_data, new_data, previous_hash, current_hash)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
            bookId,
            bookTitle,
            action,
            changedBy,
            changedByUsername,
            oldData,
            newData,
            previousHash,
            currentHash
        ]
    );
}

const allowedCategories = [
    "Fiction",
    "Nonfiction",
    "Science",
    "History",
    "Technology",
    "Biography",
    "Mystery",
    "Fantasy",
    "Education"
];

const MAX_BOOK_QUANTITY = 10000;

function validateBookInput(book) {
    const quantityRaw = String(book.quantity).trim();

    if (!book.title || book.title.trim() === "") {
        return "Book title is required";
    }

    if (!book.author || book.author.trim() === "") {
        return "Book author is required";
    }

    if (!book.category || book.category.trim() === "") {
        return "Book category is required";
    }

    if (!allowedCategories.includes(book.category)) {
        return "Invalid book category";
    }

    // Only allow normal whole numbers like 0, 1, 25, 100
    // Blocks: -1, 1.5, 1e+45, abc, empty values
    if (!/^\d+$/.test(quantityRaw)) {
        return "Book quantity must be a whole number from 0 to 10000";
    }

    const quantity = Number(quantityRaw);

    if (!Number.isSafeInteger(quantity)) {
        return "Book quantity is too large";
    }

    if (quantity < 0 || quantity > MAX_BOOK_QUANTITY) {
        return "Book quantity must be between 0 and 10000";
    }

    return null;
}



async function logUserAction(client, userId, action, description) {
    try {
        await client.query(
            "INSERT INTO user_logs (user_id, action, description) VALUES ($1, $2, $3)",
            [userId, action, description]
        );
    } catch (error) {
        console.error("Failed to write user log:", error.message);
        throw error;
    }
}


function createLogHash(previousHash, logData) {
    const secret = process.env.SECRET_KEY;

    return crypto
        .createHmac("sha256", secret)
        .update(previousHash + JSON.stringify(logData))
        .digest("hex");
}



Database_Creation().then(() => {
    app.listen(port, () => {
        console.log('Server is running on http://localhost:3000');
    });
})


async function Database_Creation(){
    try{
        await pool.query(` CREATE TABLE IF NOT EXISTS users (
                id SERIAL PRIMARY KEY,
                username VARCHAR(100) NOT NULL
                    CHECK (char_length(trim(username)) >= 3),
                email VARCHAR(255) UNIQUE NOT NULL,
                password TEXT NOT NULL,
                role VARCHAR(20) NOT NULL DEFAULT 'user'
                    CHECK (role IN ('user', 'librarian', 'admin')),
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS books (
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

            CREATE TABLE IF NOT EXISTS user_logs (
                id SERIAL PRIMARY KEY,
                user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
                action VARCHAR(100) NOT NULL,
                description TEXT,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS book_logs (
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
                ), previous_hash TEXT,
                current_hash TEXT
            );

            CREATE TABLE IF NOT EXISTS borrowings (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
                borrowed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                returned_at TIMESTAMP,
                status VARCHAR(20) NOT NULL DEFAULT 'BORROWED'
                    CHECK (status IN ('BORROWED', 'RETURNED')),
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

                CHECK (
                    returned_at IS NULL
                    OR returned_at >= borrowed_at
                )
            );

            CREATE TABLE IF NOT EXISTS borrowed_books (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
                quantity INTEGER NOT NULL DEFAULT 1,
                borrowed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                returned_at TIMESTAMP,
                status VARCHAR(20) NOT NULL DEFAULT 'BORROWED'
                    CHECK (status IN ('BORROWED', 'RETURNED')),
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

                CHECK (
                    returned_at IS NULL
                    OR returned_at >= borrowed_at
                )
            );

            ALTER TABLE borrowed_books
            ADD COLUMN IF NOT EXISTS returned_at TIMESTAMP;

            ALTER TABLE borrowed_books
            ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'BORROWED';

            ALTER TABLE borrowed_books
            ADD COLUMN IF NOT EXISTS created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;

            CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

            CREATE INDEX IF NOT EXISTS idx_books_title ON books(title);
            CREATE INDEX IF NOT EXISTS idx_books_author ON books(author);
            CREATE INDEX IF NOT EXISTS idx_books_category ON books(category);

            CREATE INDEX IF NOT EXISTS idx_user_logs_user_id ON user_logs(user_id);
            CREATE INDEX IF NOT EXISTS idx_user_logs_created_at ON user_logs(created_at);

            CREATE INDEX IF NOT EXISTS idx_book_logs_book_id ON book_logs(book_id);
            CREATE INDEX IF NOT EXISTS idx_book_logs_action ON book_logs(action);
            CREATE INDEX IF NOT EXISTS idx_book_logs_created_at ON book_logs(created_at);

            CREATE INDEX IF NOT EXISTS idx_borrowings_user_id ON borrowings(user_id);
            CREATE INDEX IF NOT EXISTS idx_borrowings_book_id ON borrowings(book_id);
            CREATE INDEX IF NOT EXISTS idx_borrowings_status ON borrowings(status);

            CREATE INDEX IF NOT EXISTS idx_borrowed_books_user_id ON borrowed_books(user_id);
            CREATE INDEX IF NOT EXISTS idx_borrowed_books_book_id ON borrowed_books(book_id);
            CREATE INDEX IF NOT EXISTS idx_borrowed_books_status ON borrowed_books(status);`)
        console.log("Database tables are ready");

    } catch (error){
        console.error("Database initialization failed", error.message);
        process.exit(1);
    }

}

