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

    });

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

app.get("/api/books", verifyToken,authorizeRoles("librarian"), async (req, res) => {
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

app.post("/api/books", verifyToken, authorizeRoles("librarian"), async (req, res) => {
    try {
        const validationError = validateBookInput(req.body);

        if (validationError) {
            return res.status(400).json({ message: validationError });
        }
    
        const cleanedBook = cleanBookInput(req.body);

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


//start server
app.listen(port, () => {
    console.log('Server is running on http://localhost:3000');
});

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
    await pool.query(
        `INSERT INTO book_logs
        (book_id, book_title, action, changed_by, changed_by_username, old_data, new_data)
        VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
            bookId,
            bookTitle,
            action,
            changedBy,
            changedByUsername,
            oldData,
            newData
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