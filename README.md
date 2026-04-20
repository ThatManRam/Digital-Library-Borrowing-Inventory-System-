# Digital-Library-Borrowing-Inventory-System-


# Installation

Requires node, postgressql 

install everything with npm using:
npm i express bcrypt pg jsonwebtoken dotenv

You will also need a .env with these:
SECRET_KEY=
PORT=
DB_USER=
DB_PASSWORD=
DB_PORT=
DB_NAME=

The SECRET_KEY is used in the encryption.
the PORT is what port you want the website to run on
the DB_USER is the user of the postgres db
the DB_PASSWORD is the password of that user
the DB_PORT is the database port
the DB_NAME is the table that contains the info.

Make sure none of this is put on the github using the .gitignore and do not make this public

# Running
In order to run you need to use:
npm run devStart

make sure the database is right when running