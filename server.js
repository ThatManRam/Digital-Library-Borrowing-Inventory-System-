const express = require("express")
const bcrypt = require("bcrypt")
const pg = require("pg")
const jwt = require("jsonwebtoken")
const dotenv = require("dotenv")
const validator = require("validator");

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

app.get('/Library',verifyToken,authorizeRoles("user"),(req, res)=> {
    res.render("LibraryUser.ejs", {
        username: req.user.username
    })

});

app.get('/Librarian', verifyToken, authorizeRoles("librarian"), (req, res) => {
    res.render("LibraryLibrarian.ejs", {
        username: req.user.username
    });
});

app.get('/Login',(req, res)=> {
    res.render("Login.ejs")
});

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
            sameSite: "strict",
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

app.get("/api/books", verifyToken, async (req, res) => {
    try {
        const result = await pool.query(
            "SELECT * FROM books ORDER BY id DESC"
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
            "SELECT id, title, quantity, author, publish_date, image, about FROM books ORDER BY id DESC"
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
        const { title, quantity, author, publish_date, image, about } = req.body;
        const cleanedBook = cleanBookInput(req.body);

        const result = await pool.query(
            `INSERT INTO books 
            (title, quantity, author, publish_date, image, about)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING *`,
            [
                cleanedBook.title,
                cleanedBook.quantity,
                cleanedBook.author,
                cleanedBook.publish_date,
                cleanedBook.image,
                cleanedBook.about
            ]
);

        res.status(201).json(result.rows[0]);

    } catch (error) {
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
    }
});

app.put("/api/books/:id", verifyToken, authorizeRoles("librarian"), async (req, res) => {
    try {
        const { id } = req.params;
        const { title, quantity, author, publish_date, image, about } = req.body;
        const cleanedBook = cleanBookInput(req.body);
        
        const result = await pool.query(
            `UPDATE books
             SET title = $1,
                 quantity = $2,
                 author = $3,
                 publish_date = $4,
                 image = $5,
                 about = $6
             WHERE id = $7
             RETURNING *`,
            [
                cleanedBook.title,
                cleanedBook.quantity,
                cleanedBook.author,
                cleanedBook.publish_date,
                cleanedBook.image,
                cleanedBook.about,
                id
            ]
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

app.delete("/api/books/:id", verifyToken, authorizeRoles("librarian"), async (req, res) => {
    try {
        const { id } = req.params;

        const result = await pool.query(
            "DELETE FROM books WHERE id = $1 RETURNING *",
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: "Book not found" });
        }

        res.json({ message: "Book deleted" });

    } catch (error) {
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
    }
});

app.get("/api/borrowings", verifyToken, authorizeRoles("user"), async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT borrowings.id,
                    borrowings.book_id,
                    borrowings.borrowed_at,
                    borrowings.returned_at,
                    COALESCE(
                        borrowings.status,
                        CASE
                            WHEN borrowings.returned_at IS NULL THEN 'BORROWED'
                            ELSE 'RETURNED'
                        END
                    ) AS status,
                    books.title,
                    books.author,
                    books.image
             FROM borrowings
             JOIN books ON books.id = borrowings.book_id
             WHERE borrowings.user_id = $1
             ORDER BY borrowings.borrowed_at DESC`,
            [req.user.userId]
        );

        res.json(result.rows);
    } catch (error) {
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
    }
});

app.get("/api/my-history", verifyToken, authorizeRoles("user"), async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT borrowings.id,
                    borrowings.book_id,
                    borrowings.borrowed_at,
                    borrowings.returned_at,
                    COALESCE(
                        borrowings.status,
                        CASE
                            WHEN borrowings.returned_at IS NULL THEN 'BORROWED'
                            ELSE 'RETURNED'
                        END
                    ) AS status,
                    books.title,
                    books.author,
                    books.image
             FROM borrowings
             JOIN books ON books.id = borrowings.book_id
             WHERE borrowings.user_id = $1
             ORDER BY borrowings.borrowed_at DESC`,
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
        const { id } = req.params;

        await client.query("BEGIN");

        const bookResult = await client.query(
            "SELECT * FROM books WHERE id = $1 FOR UPDATE",
            [id]
        );

        const book = bookResult.rows[0];

        if (!book) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Book not found" });
        }

        const activeBorrowing = await client.query(
            `SELECT id
             FROM borrowings
             WHERE user_id = $1
               AND book_id = $2
               AND returned_at IS NULL
               AND COALESCE(status, 'BORROWED') <> 'RETURNED'`,
            [req.user.userId, id]
        );

        if (activeBorrowing.rows.length > 0) {
            await client.query("ROLLBACK");
            return res.status(400).json({ message: "You have already borrowed this book." });
        }

        if (Number(book.quantity) <= 0) {
            await client.query("ROLLBACK");
            return res.status(400).json({ message: "No copies are available to borrow." });
        }

        await client.query(
            "UPDATE books SET quantity = quantity - 1 WHERE id = $1",
            [id]
        );

        const borrowingResult = await client.query(
            `INSERT INTO borrowings (user_id, book_id, status)
             VALUES ($1, $2, 'BORROWED')
             RETURNING *`,
            [req.user.userId, id]
        );

        await logUserAction(
            client,
            req.user.userId,
            "borrow_book",
            `${req.user.username} borrowed ${book.title}`
        );

        await client.query("COMMIT");

        res.status(201).json({
            message: "Book borrowed successfully",
            borrowing: borrowingResult.rows[0]
        });
    } catch (error) {
        await client.query("ROLLBACK");
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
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

        const params = [req.user.userId];
        let borrowingFilter = "";

        if (borrowing_id) {
            params.push(borrowing_id);
            borrowingFilter = "AND borrowings.id = $2";
        } else {
            params.push(book_id);
            borrowingFilter = "AND borrowings.book_id = $2";
        }

        const borrowingResult = await client.query(
            `SELECT borrowings.*, books.title
             FROM borrowings
             JOIN books ON books.id = borrowings.book_id
             WHERE borrowings.user_id = $1
               ${borrowingFilter}
               AND borrowings.returned_at IS NULL
               AND COALESCE(borrowings.status, 'BORROWED') <> 'RETURNED'
             ORDER BY borrowings.borrowed_at DESC
             LIMIT 1
             FOR UPDATE`,
            params
        );

        const borrowing = borrowingResult.rows[0];

        if (!borrowing) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Active borrowing record not found" });
        }

        await client.query(
            "UPDATE books SET quantity = quantity + 1 WHERE id = $1",
            [borrowing.book_id]
        );

        await client.query(
            "UPDATE borrowings SET status = 'RETURNED', returned_at = CURRENT_TIMESTAMP WHERE id = $1",
            [borrowing.id]
        );

        await logUserAction(
            client,
            req.user.userId,
            "RETURN",
            `${req.user.username} returned ${borrowing.title}`
        );

        await client.query("COMMIT");

        res.json({ message: "Book returned successfully" });
    } catch (error) {
        await client.query("ROLLBACK");
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
    } finally {
        client.release();
    }
});

app.put("/api/borrowings/:id/return", verifyToken, authorizeRoles("user"), async (req, res) => {
    const client = await pool.connect();

    try {
        const { id } = req.params;

        await client.query("BEGIN");

        const borrowingResult = await client.query(
            `SELECT borrowings.*, books.title
             FROM borrowings
             JOIN books ON books.id = borrowings.book_id
             WHERE borrowings.id = $1 AND borrowings.user_id = $2
             FOR UPDATE`,
            [id, req.user.userId]
        );

        const borrowing = borrowingResult.rows[0];

        if (!borrowing) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Borrowing record not found" });
        }

        if (borrowing.returned_at) {
            await client.query("ROLLBACK");
            return res.status(400).json({ message: "This book has already been returned." });
        }

        await client.query(
            "UPDATE borrowings SET status = 'RETURNED', returned_at = CURRENT_TIMESTAMP WHERE id = $1",
            [id]
        );

        await client.query(
            "UPDATE books SET quantity = quantity + 1 WHERE id = $1",
            [borrowing.book_id]
        );

        await logUserAction(
            client,
            req.user.userId,
            "RETURN",
            `${req.user.username} returned ${borrowing.title}`
        );

        await client.query("COMMIT");

        res.json({ message: "Book returned successfully" });
    } catch (error) {
        await client.query("ROLLBACK");
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
    } finally {
        client.release();
    }
});

ensureBorrowingsTable().then(() => {
    app.listen(port, () => {
        console.log('Server is running on http://localhost:3000');
    });
}).catch((error) => {
    console.error("Failed to initialize database:", error.message);
    process.exit(1);
});


function cleanBookInput(book) {
    return {
        title: validator.escape(book.title || "").trim(),
        quantity: Number(book.quantity),
        author: validator.escape(book.author || "").trim(),
        publish_date: book.publish_date || null,
        image: book.image || "",
        about: validator.escape(book.about || "").trim()
    };
}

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

function validateBookInput(book) {
    const quantity = Number(book.quantity);

    if (!book.title || book.title.trim() === "") {
        return "Book title is required";
    }

    if (!book.author || book.author.trim() === "") {
        return "Book author is required";
    }

    if (!Number.isInteger(quantity) || quantity < 0) {
        return "Book quantity must be a whole number greater than or equal to 0";
    }

    return null;
}

async function ensureBorrowingsTable() {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS borrowings (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
            borrowed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            returned_at TIMESTAMP,
            status VARCHAR(20) NOT NULL DEFAULT 'BORROWED',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `);

    await pool.query(`
        ALTER TABLE borrowings
        ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'BORROWED'
    `);

    await pool.query(`
        UPDATE borrowings
        SET status = 'RETURNED'
        WHERE returned_at IS NOT NULL
          AND status <> 'RETURNED'
    `);

    await pool.query(`
        UPDATE borrowings
        SET status = 'BORROWED'
        WHERE returned_at IS NULL
          AND status <> 'BORROWED'
    `);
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
