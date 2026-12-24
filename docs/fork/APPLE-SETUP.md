# The iPhone app through TestFlight

GitHub builds the app. Your Mac signs it and sends it to Apple. Your keys never leave the Mac, and none is on GitHub.

You need a paid Apple Developer membership and Xcode on the Mac.

## Once

1. **Your team id.** [developer.apple.com/account](https://developer.apple.com/account), Membership details: ten letters and digits.
2. **A key for sending the app.** [App Store Connect](https://appstoreconnect.apple.com/access/integrations/api), Users and Access, Integrations, App Store Connect API, Team Keys. Make one with the role **Admin**; a lesser role cannot use the certificate that Apple keeps for you. Download it, which works only once, and copy the **Issuer ID** above the list.
3. **Register the app's identifier.** Run the command below. It registers `com.cryptoxinu.helmline` and then stops, because the app is not there yet. In a copy of this project of your own, set another `bundleId` in `fork/identity.json` first; an identifier belongs to one team.
4. **The app itself.** App Store Connect, Apps, +, New App: iOS, any name that is free, your language, the identifier from step 3, any SKU. Under User Access, choose **Limited Access** and only the people who may see it; admins of the account always can. Nothing else has to be filled in.
5. **The app group,** through which the app fills its widget and the Lock Screen card. [developer.apple.com/account](https://developer.apple.com/account/resources/identifiers/list/applicationGroup), Identifiers, App Groups, +: `group.com.cryptoxinu.helmline`. Then open each of the three identifiers (`com.cryptoxinu.helmline`, and the same with `.widgets` and `.sharing`), App Groups, Edit, and choose the group. Apple has no way to do this with a key.
6. **Yourself as a tester.** After the first upload, on the app's TestFlight page: Internal Testing, +, make a group with automatic distribution and add yourself. The builds are marked for internal testing only, so Apple does not let them go to outside testers, and testers of your other apps do not get them. Then install Apple's TestFlight app on the iPhone and sign in with the same Apple Account.
7. **A key for messages and the Lock Screen card.** This is another key than the one in step 2; [RUNNING.md](RUNNING.md) has the three steps.

## Each time

```
./fk testflight --key ~/path/AuthKey_XXXXXXXXXX.p8 --issuer <issuer id> --team <team id>
```

It takes the newest archive that GitHub built from `main`, gives it your team and the next build number, checks it, has Xcode sign and send it, and waits until TestFlight has it. That is often a quarter of an hour, most of it Apple's. A build works for 90 days.

`./fk testflight --rehearse` does all of it that needs no key and sends nothing. `--archive <folder>` uses an archive of your own, made with `./fk ios --out <folder>`.

## When it stops

| It says                         | Do this                                                                                |
| ------------------------------- | -------------------------------------------------------------------------------------- |
| Apple does not accept this key  | The key, its file name or the issuer id do not belong together, or the key was revoked |
| App Store Connect has no app    | Step 4                                                                                 |
| The archive is not right        | A build of ours is broken; the lines below it say where                                |
| Something about cloud signing   | The key from step 2 does not have the role Admin                                       |
| A required agreement is missing | Accept the new agreement on developer.apple.com                                        |
| No profiles were found          | The app group of step 5 is missing, or one of the three identifiers is not in it       |
| The app group is not available  | Another team has registered this identifier; use one of your own, as in step 3         |
